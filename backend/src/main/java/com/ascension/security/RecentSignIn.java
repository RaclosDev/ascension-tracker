package com.ascension.security;

import com.ascension.exception.CodedException;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;

import java.time.Duration;
import java.time.Instant;

/**
 * Deleting the account, taking a copy of everything or replacing it asks for a sign-in from a moment
 * ago: a phone left unlocked, with a session that renews itself for weeks, is not enough.
 */
public final class RecentSignIn {

    /** When the person signed in, in epoch seconds; renewing the session keeps the original time. */
    public static final String CLAIM = "auth_time";
    static final Duration MAX_AGE = Duration.ofMinutes(15);

    private RecentSignIn() {
    }

    public static void require(Jwt jwt) {
        Object claim = jwt.getClaims().get(CLAIM);
        long signedInAt = claim instanceof Number seconds ? seconds.longValue()
                : claim instanceof Instant instant ? instant.getEpochSecond() : 0;
        if (Instant.now().getEpochSecond() - signedInAt > MAX_AGE.toSeconds()) {
            throw new CodedException(HttpStatus.FORBIDDEN, "REAUTH_REQUIRED",
                    "Vuelve a iniciar sesión para confirmar que eres tú.");
        }
    }
}
