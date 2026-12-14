package com.ascension.service;

import com.ascension.exception.ExternalApiException;
import jakarta.annotation.PreDestroy;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

/** Isolates blocking providers and bounds both running and queued work. */
@Component
public class ExternalApiExecution {
    private final ExecutorService food = pool("food-api-", 8, 16);
    private final ExecutorService gemini = pool("gemini-api-", 4, 8);

    private static ExecutorService pool(String prefix, int threads, int queueSize) {
        AtomicInteger sequence = new AtomicInteger();
        return new ThreadPoolExecutor(threads, threads, 0, TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<>(queueSize), task -> {
                    Thread thread = new Thread(task, prefix + sequence.incrementAndGet());
                    thread.setDaemon(true);
                    return thread;
                }, new ThreadPoolExecutor.AbortPolicy());
    }

    public <T> List<Future<T>> search(List<Callable<T>> tasks, long timeoutMs) {
        try {
            return food.invokeAll(tasks, timeoutMs, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw unavailable("Food", ex);
        } catch (RejectedExecutionException ex) {
            throw unavailable("Food", ex);
        }
    }

    public <T> T generate(Callable<T> task, long timeoutMs) {
        return bounded(gemini, "Gemini", task, timeoutMs);
    }

    /**
     * A single food lookup (barcode) with a total deadline. It runs on the food pool instead of the
     * request thread, so a silent provider frees the Tomcat thread when the deadline passes instead of
     * holding it for connect plus read timeouts (up to 20 s).
     */
    public <T> T lookup(String provider, Callable<T> task, long timeoutMs) {
        return bounded(food, provider, task, timeoutMs);
    }

    private <T> T bounded(ExecutorService pool, String provider, Callable<T> task, long timeoutMs) {
        Future<T> future;
        try {
            future = pool.submit(task);
        } catch (RejectedExecutionException ex) {
            throw unavailable(provider, ex);
        }
        try {
            return future.get(timeoutMs, TimeUnit.MILLISECONDS);
        } catch (TimeoutException ex) {
            throw new ExternalApiException(provider, HttpStatus.GATEWAY_TIMEOUT,
                    "Se ha agotado el plazo de respuesta de " + provider, ex);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw unavailable(provider, ex);
        } catch (ExecutionException ex) {
            if (ex.getCause() instanceof RuntimeException runtime) throw runtime;
            throw new ExternalApiException(provider, HttpStatus.BAD_GATEWAY,
                    "Fallo de comunicación con " + provider, ex.getCause());
        } finally {
            if (!future.isDone()) future.cancel(true);
        }
    }

    private ExternalApiException unavailable(String provider, Exception cause) {
        return new ExternalApiException(provider, HttpStatus.SERVICE_UNAVAILABLE,
                "Servicio externo ocupado o petición interrumpida", cause);
    }

    @PreDestroy
    public void close() {
        food.shutdownNow();
        gemini.shutdownNow();
    }
}
