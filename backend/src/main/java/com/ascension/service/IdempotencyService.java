package com.ascension.service;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Slf4j
@Service
public class IdempotencyService {
    public record Result(int status, String contentType, byte[] body) {}

    /**
     * How long a claim may stay unfinished before another attempt with the same key takes it over.
     * The slowest operation run this way is an AI call (Gemini has a 25 s total deadline), so a claim
     * older than this belongs to an instance that died or a request that was already abandoned.
     */
    static final int LEASE_SECONDS = 60;
    /** Restoring a backup at its quotas writes tens of thousands of rows. */
    static final int LONG_SECONDS = 180;
    private static final long POLL_MILLIS = 200;
    private static final byte[] KEY_REUSED = "{\"error\":\"Idempotency key reused with different request\"}".getBytes(StandardCharsets.UTF_8);
    private static final byte[] IN_PROGRESS = "{\"error\":\"Request with this Idempotency-Key is still in progress\"}".getBytes(StandardCharsets.UTF_8);

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final TransactionTemplate longTransaction;

    public IdempotencyService(JdbcTemplate jdbc, PlatformTransactionManager manager) {
        this.jdbc = jdbc;
        this.transaction = new TransactionTemplate(manager);
        this.transaction.setTimeout(30);
        this.longTransaction = new TransactionTemplate(manager);
        this.longTransaction.setTimeout(LONG_SECONDS);
    }

    /**
     * Runs the operation and the claim in one transaction: the business write and the stored response
     * commit or roll back together. A concurrent retry waits on the claim's row lock and then replays.
     * Use it only for operations that never wait on an external service, because the connection stays
     * taken for the whole operation.
     */
    public Result execute(String email, String key, String hash, Supplier<Result> operation) {
        return execute(transaction, email, key, hash, operation);
    }

    /** The same with more time: if the browser gives up waiting, its retry replays the stored answer. */
    public Result executeLong(String email, String key, String hash, Supplier<Result> operation) {
        return execute(longTransaction, email, key, hash, operation);
    }

    private Result execute(TransactionTemplate within, String email, String key, String hash, Supplier<Result> operation) {
        return within.execute(status -> {
            int claimed = jdbc.update("INSERT INTO idempotent_requests(user_email, request_key, request_hash) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", email, key, hash);
            if (claimed == 0) {
                return jdbc.queryForObject("SELECT request_hash, response_status, content_type, response_body FROM idempotent_requests WHERE user_email = ? AND request_key = ?",
                        (rs, row) -> !hash.equals(rs.getString(1))
                                ? new Result(409, "application/json", KEY_REUSED)
                                : new Result(rs.getInt(2), rs.getString(3), rs.getBytes(4)), email, key);
            }
            Result result = operation.get();
            if (result.status() >= 400) {
                status.setRollbackOnly();
            } else {
                jdbc.update("UPDATE idempotent_requests SET response_status = ?, content_type = ?, response_body = ? WHERE user_email = ? AND request_key = ?",
                        result.status(), result.contentType(), result.body(), email, key);
            }
            return result;
        });
    }

    /**
     * For operations that wait on an external service (the AI routes): commits the claim, runs the
     * operation without holding any database connection, then stores the response in a second short
     * statement. A retry that arrives meanwhile polls the claim (no connection held while it sleeps)
     * and replays the stored response; if the operation fails the claim is dropped so a retry runs it
     * again. The business writes commit on their own, so the only gap is a crash between that commit
     * and storing the response; after {@link #LEASE_SECONDS} a retry would run the operation again.
     */
    public Result executeOutsideTransaction(String email, String key, String hash, Supplier<Result> operation) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(LEASE_SECONDS);
        while (!claim(email, key, hash)) {
            Stored stored = find(email, key);
            if (stored == null) continue; // The previous attempt failed and dropped its claim.
            if (!hash.equals(stored.hash())) return new Result(409, "application/json", KEY_REUSED);
            if (stored.status() != null) return new Result(stored.status(), stored.contentType(), stored.body());
            if (stored.stale() && takeOver(email, key)) {
                log.warn("Idempotency claim abandoned for longer than {} s; running the operation again", LEASE_SECONDS);
                break;
            }
            if (System.nanoTime() > deadline) return new Result(409, "application/json", IN_PROGRESS);
            pause();
        }
        Result result;
        try {
            result = operation.get();
        } catch (RuntimeException | Error e) {
            drop(email, key);
            throw e;
        }
        if (result.status() >= 400) {
            drop(email, key);
        } else {
            jdbc.update("UPDATE idempotent_requests SET response_status = ?, content_type = ?, response_body = ? WHERE user_email = ? AND request_key = ?",
                    result.status(), result.contentType(), result.body(), email, key);
        }
        return result;
    }

    private record Stored(String hash, Integer status, String contentType, byte[] body, boolean stale) {}

    private boolean claim(String email, String key, String hash) {
        return jdbc.update("INSERT INTO idempotent_requests(user_email, request_key, request_hash) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", email, key, hash) == 1;
    }

    private Stored find(String email, String key) {
        return jdbc.query("SELECT request_hash, response_status, content_type, response_body, created_at < CURRENT_TIMESTAMP - (? * INTERVAL '1 second') "
                        + "FROM idempotent_requests WHERE user_email = ? AND request_key = ?",
                rs -> rs.next()
                        ? new Stored(rs.getString(1), (Integer) rs.getObject(2), rs.getString(3), rs.getBytes(4), rs.getBoolean(5))
                        : null,
                LEASE_SECONDS, email, key);
    }

    /** Only one of several waiting retries wins: the condition on the age fails for the rest. */
    private boolean takeOver(String email, String key) {
        return jdbc.update("UPDATE idempotent_requests SET created_at = CURRENT_TIMESTAMP WHERE user_email = ? AND request_key = ? "
                + "AND response_status IS NULL AND created_at < CURRENT_TIMESTAMP - (? * INTERVAL '1 second')", email, key, LEASE_SECONDS) == 1;
    }

    private void drop(String email, String key) {
        jdbc.update("DELETE FROM idempotent_requests WHERE user_email = ? AND request_key = ? AND response_status IS NULL", email, key);
    }

    private static void pause() {
        try {
            Thread.sleep(POLL_MILLIS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting for an idempotent request", e);
        }
    }

    @Scheduled(cron = "0 30 3 * * *")
    public void cleanup() {
        jdbc.update("DELETE FROM idempotent_requests WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '30 days'");
    }
}
