package com.ascension.service.auth;

import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.Map;

/**
 * At most one account email of each kind per address and minute, so nobody can flood the inbox of
 * another person. The kinds count apart: the notice that a failed sign-in sends to an existing account
 * must not use up the reset link asked for right after it.
 */
@Component
public class AccountEmailThrottle {

    static final Duration INTERVAL = Duration.ofMinutes(1);

    enum Kind {
        /** "You already have an account". */
        NOTICE,
        /** Reset link, or "sign in with Google" for an account without password. */
        RESET
    }

    private final Map<Kind, EmailKeyedLimiter> limiters = Map.of(
            Kind.NOTICE, new EmailKeyedLimiter(1, INTERVAL, Clock.systemUTC()),
            Kind.RESET, new EmailKeyedLimiter(1, INTERVAL, Clock.systemUTC()));

    /** Whether an email of this kind may be sent to this address now; if so, it counts as sent. */
    boolean tryAcquire(Kind kind, String email) {
        return limiters.get(kind).tryRecord(email);
    }
}
