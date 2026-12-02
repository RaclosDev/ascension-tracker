package com.ascension.service;

import com.ascension.config.AdminProperties;
import com.ascension.service.auth.AccountEmails;
import com.ascension.service.auth.EmailSender;
import com.ascension.util.Emails;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;

/** Coach mode is invite-only: an admin grants it to an email, and only then can that account turn it on. */
@Service
public class CoachAccessService {

    public static final String ACCESS_REQUIRED = "El modo entrenador está en prueba cerrada. Solicita acceso.";

    private final JdbcTemplate jdbc;
    private final AdminProperties admins;
    private final boolean open;
    private final EmailSender emails;
    private final PushNotificationService push;
    private final String baseUrl;

    public CoachAccessService(JdbcTemplate jdbc, AdminProperties admins,
                              @Value("${app.coach.access.open:false}") boolean open, EmailSender emails,
                              PushNotificationService push,
                              @Value("${app.public-base-url:https://ascension.raclos.es}") String baseUrl) {
        this.jdbc = jdbc;
        this.admins = admins;
        this.open = open;
        this.emails = emails;
        this.push = push;
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
    }

    public record Grant(String email, Instant grantedAt) {
    }

    public boolean allowed(String email) {
        if (open || admins.isAdmin(email)) return true;
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM coach_access WHERE email = ?",
                Integer.class, Emails.normalizeRequired(email));
        return count != null && count > 0;
    }

    public void requireAllowed(String email) {
        if (!allowed(email)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, ACCESS_REQUIRED);
    }

    /** Grants the access and, the first time only, tells the person by email and push. */
    public void grant(String email) {
        String to = Emails.normalizeRequired(email);
        int added = jdbc.update("INSERT INTO coach_access (email) VALUES (?) ON CONFLICT (email) DO NOTHING", to);
        if (added == 0) return;
        if (emails.enabled()) emails.send(AccountEmails.coachAccessGranted(to, baseUrl));
        push.sendAsync(to, "Ya puedes probar el modo entrenador",
                "Actívalo desde Entrenador para invitar a tus atletas.", "coach-access", "/entrenador");
    }

    /** Takes back the right to turn coach mode on; a coach who already did keeps their workspace. */
    public void revoke(String email) {
        jdbc.update("DELETE FROM coach_access WHERE email = ?", Emails.normalizeRequired(email));
    }

    public List<Grant> list() {
        return jdbc.query("SELECT email, granted_at FROM coach_access ORDER BY granted_at DESC",
                (rs, i) -> new Grant(rs.getString(1), rs.getTimestamp(2).toInstant()));
    }
}
