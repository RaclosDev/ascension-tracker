package com.ascension.service;

import com.ascension.dto.AccountExportDtos.Consent;
import com.ascension.dto.AccountExportDtos.Passkey;
import com.ascension.dto.AccountExportDtos.Payment;
import com.ascension.util.Emails;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** Consents, passkeys and payments of an account, for its data export. */
@Service
public class AccountExportService {

    private final JdbcTemplate jdbc;

    public AccountExportService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Consent> consents(String email) {
        return jdbc.query("""
                SELECT c.kind, c.granted, c.version, c.created_at
                FROM user_consents c JOIN users u ON u.id = c.user_id
                WHERE u.email = ? ORDER BY c.created_at, c.id
                """, (rs, n) -> new Consent(rs.getString("kind"), rs.getBoolean("granted"), rs.getString("version"),
                instant(rs, "created_at")), Emails.normalize(email));
    }

    /** The keys themselves stay out: only the owner's device can use them and here they mean nothing. */
    public List<Passkey> passkeys(String email) {
        return jdbc.query("""
                SELECT p.name, p.created_at, p.last_used_at
                FROM passkeys p JOIN users u ON u.id = p.user_id
                WHERE u.email = ? ORDER BY p.created_at, p.id
                """, (rs, n) -> new Passkey(rs.getString("name"), instant(rs, "created_at"), instant(rs, "last_used_at")),
                Emails.normalize(email));
    }

    public List<Payment> payments(String email) {
        return jdbc.query("""
                SELECT p.plan, p.amount_cents, p.vat_cents, p.currency, p.period_start, p.period_end, p.method,
                       p.reference, p.created_at
                FROM coach_payments p JOIN users u ON u.id = p.coach_user_id
                WHERE u.email = ? ORDER BY p.created_at
                """, (rs, n) -> new Payment(rs.getString("plan"), rs.getInt("amount_cents"), rs.getInt("vat_cents"),
                rs.getString("currency"), rs.getObject("period_start", LocalDate.class),
                rs.getObject("period_end", LocalDate.class), rs.getString("method"), rs.getString("reference"),
                instant(rs, "created_at")), Emails.normalize(email));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }
}
