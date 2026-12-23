package com.ascension.service.auth;

import com.ascension.service.auth.AuthAccounts.Account;
import com.ascension.util.Emails;
import com.ascension.util.PiiMasker;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Duration;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Sign-up and sign-in with email and password. Signing up never opens a session and answers the same
 * whether or not the address already has an account: a new account is created unverified and gets a
 * confirmation link ({@link EmailVerificationService}); an existing one gets an email saying so.
 */
@Service
public class PasswordAuthService {

    private static final Logger log = LoggerFactory.getLogger(PasswordAuthService.class);

    static final int MAX_LOGIN_FAILURES = 10;
    static final int MAX_ACCOUNT_FAILURES = 60;
    static final Duration LOGIN_WINDOW = Duration.ofMinutes(15);
    private static final int MAX_EMAIL_LENGTH = 254;
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    static final String INVALID_CREDENTIALS = "Email o contraseña incorrectos.";

    private final JdbcTemplate jdbc;
    private final AuthAccounts accounts;
    private final EmailSender emailSender;
    private final EmailVerificationService verification;
    private final AccountEmailThrottle throttle;
    private final String publicBaseUrl;
    private final BCryptPasswordEncoder encoder;
    private final String dummyHash;
    private final EmailKeyedLimiter loginFailures;
    private final EmailKeyedLimiter accountFailures;
    private final TransactionTemplate transaction;

    public PasswordAuthService(JdbcTemplate jdbc, AuthAccounts accounts, EmailSender emailSender,
                               EmailVerificationService verification, AccountEmailThrottle throttle,
                               PlatformTransactionManager transactionManager,
                               @Value("${app.public-base-url:https://ascension.raclos.es}") String publicBaseUrl) {
        this.jdbc = jdbc;
        this.transaction = new TransactionTemplate(transactionManager);
        this.accounts = accounts;
        this.emailSender = emailSender;
        this.verification = verification;
        this.throttle = throttle;
        this.publicBaseUrl = stripTrailingSlash(publicBaseUrl);
        this.encoder = new BCryptPasswordEncoder(12);
        // Compared against when the email has no password, so the answer takes as long either way.
        this.dummyHash = encoder.encode(AuthHashes.randomToken(16));
        this.loginFailures = new EmailKeyedLimiter(MAX_LOGIN_FAILURES, LOGIN_WINDOW, Clock.systemUTC());
        this.accountFailures = new EmailKeyedLimiter(MAX_ACCOUNT_FAILURES, LOGIN_WINDOW, Clock.systemUTC());
    }

    BCryptPasswordEncoder encoder() {
        return encoder;
    }

    /**
     * Sign-up. The caller cannot tell from the answer (nor, as far as possible, from the time it takes)
     * whether the address already had an account: the password is always hashed and the emails are
     * sent without waiting for the provider. Invalid emails and weak passwords are rejected before
     * looking at any account. Needs an email provider, since nothing else can confirm the address.
     * The password is hashed before the transaction: it takes a quarter of a second on purpose and
     * would hold a database connection meanwhile.
     */
    public void register(String rawEmail, String password) {
        String email = validEmail(rawEmail);
        PasswordPolicy.validate(password, email);
        if (!emailSender.enabled()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "El registro por email no está disponible ahora mismo.");
        }
        String passwordHash = encoder.encode(password);
        transaction.executeWithoutResult(status -> createOrNotify(email, passwordHash));
    }

    private void createOrNotify(String email, String passwordHash) {
        int created = jdbc.update("""
                INSERT INTO users (email, name, password_hash, email_verified, tokens_valid_after)
                VALUES (?, ?, ?, FALSE, NOW() - INTERVAL '1 second')
                ON CONFLICT (email) DO NOTHING
                """, email, email.split("@", 2)[0], passwordHash);
        if (created > 0) {
            log.info("Account created with a password: {}", PiiMasker.maskEmail(email));
            Account account = accounts.findByEmail(email).orElseThrow();
            verification.sendLink(account.id(), account.email());
        } else if (throttle.tryAcquire(AccountEmailThrottle.Kind.NOTICE, email)) {
            emailSender.send(AccountEmails.alreadyRegistered(email, publicBaseUrl));
            log.info("Sign-up for an existing account: {}", PiiMasker.maskEmail(email));
        }
    }

    /**
     * Checks the password and, still holding the account's row, opens the session. Same 401 for an unknown
     * email, an account without password and a wrong password; 429 after {@link #MAX_LOGIN_FAILURES} failures
     * for the email from one address in {@link #LOGIN_WINDOW}, or {@link #MAX_ACCOUNT_FAILURES} from anywhere.
     * Counting per address keeps one person from locking the owner out by typing wrong passwords.
     */
    public <T> T login(String rawEmail, String password, String clientIp, Function<Account, T> open) {
        String email = Emails.normalize(rawEmail);
        if (email == null || email.isEmpty() || email.length() > MAX_EMAIL_LENGTH || password == null) {
            throw unauthorized();
        }
        requireAttemptsLeft(email, clientIp);
        Account account = accounts.findByEmail(email).orElse(null);
        if (!matches(account, password)) {
            throw failed(email, clientIp);
        }
        return openSession(account, clientIp, () -> { }, open);
    }

    /**
     * Uses the link of the verification email. It also asks for the password: the link alone only says who
     * reads the mailbox, and someone else may have signed up with this address and be waiting for its
     * owner to verify it for them.
     */
    public <T> T verifyEmail(String token, String password, String clientIp, Function<Account, T> open) {
        if (password == null || password.isEmpty()) {
            throw badRequest("Escribe la contraseña de tu cuenta para confirmar tu email.");
        }
        Account account = accounts.findById(verification.ownerOf(token)).orElseThrow(() -> badRequest(EmailVerificationService.INVALID_LINK));
        requireAttemptsLeft(account.email(), clientIp);
        if (!matches(account, password)) {
            throw failed(account.email(), clientIp);
        }
        return openSession(account, clientIp, () -> verification.confirm(account.id()), open);
    }

    /** Slow on purpose, so it runs without holding a database connection. */
    private boolean matches(Account account, String password) {
        String hash = account != null && account.passwordHash() != null ? account.passwordHash() : dummyHash;
        boolean matches = !PasswordPolicy.tooLong(password) && encoder.matches(password, hash);
        return matches && account != null && account.passwordHash() != null;
    }

    /** The password may have been reset while it was being checked: it must still be the one that matched. */
    private <T> T openSession(Account checked, String clientIp, Runnable before, Function<Account, T> open) {
        T opened = transaction.execute(status -> {
            Account current = accounts.findByEmailForUpdate(checked.email())
                    .filter(a -> checked.passwordHash().equals(a.passwordHash())).orElseThrow(PasswordAuthService::unauthorized);
            before.run();
            return open.apply(current);
        });
        loginFailures.reset(attemptKey(checked.email(), clientIp));
        return opened;
    }

    private void requireAttemptsLeft(String email, String clientIp) {
        if (loginFailures.exhausted(attemptKey(email, clientIp)) || accountFailures.exhausted(email)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "Demasiados intentos. Espera unos minutos o restablece la contraseña.");
        }
    }

    private ResponseStatusException failed(String email, String clientIp) {
        loginFailures.record(attemptKey(email, clientIp));
        accountFailures.record(email);
        log.info("Failed password sign-in for {}", PiiMasker.maskEmail(email));
        return unauthorized();
    }

    private static String attemptKey(String email, String clientIp) {
        return email + "|" + clientIp;
    }

    void requireEmailProvider() {
        if (!emailSender.enabled()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "El restablecimiento de contraseña por email no está disponible ahora mismo.");
        }
    }

    static String validEmail(String rawEmail) {
        String email = Emails.normalize(rawEmail);
        if (email == null || email.length() > MAX_EMAIL_LENGTH || !EMAIL.matcher(email).matches()) {
            throw badRequest("Escribe un email válido.");
        }
        return email;
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private static ResponseStatusException unauthorized() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, INVALID_CREDENTIALS);
    }

    static String stripTrailingSlash(String url) {
        return url != null && url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }
}
