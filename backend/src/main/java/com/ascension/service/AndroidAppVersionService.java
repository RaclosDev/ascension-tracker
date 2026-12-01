package com.ascension.service;

import com.ascension.util.Emails;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Qué versión de la app de Android (versionCode) usa cada cuenta y cuándo se vio por última vez,
 * para saber quién la tiene y quién no la ha actualizado.
 */
@Service
public class AndroidAppVersionService {

    private final JdbcTemplate jdbc;

    public AndroidAppVersionService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void record(String email, int version) {
        jdbc.update("UPDATE users SET android_app_version = ?, android_app_seen_at = NOW() WHERE email = ?",
                version, Emails.normalize(email));
    }
}
