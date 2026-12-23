package com.ascension.service;

import com.ascension.dto.CoachDtos.CommentReply;
import com.ascension.exception.EntityNotFoundException;
import com.ascension.util.Emails;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * The athlete's answer to a coach's comment, on a workout or on a day: one per comment, only while they
 * work together. The coach reads it with the comment, under the same permission; here they are only told
 * which ones are new.
 */
@Service
public class CommentReplyService {

    private static final int MAX_NEWS = 50;

    private final JdbcTemplate jdbc;

    public CommentReplyService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Writes, changes or, without text, takes back the caller's answer. */
    @Transactional
    public void reply(String clientEmail, UUID commentId, String text) {
        String body = text == null || text.isBlank() ? null : text.strip();
        String email = Emails.normalizeRequired(clientEmail);
        int written = jdbc.update("""
                UPDATE workout_comments c
                SET reply = ?, replied_at = CASE WHEN ?::text IS NULL THEN NULL ELSE NOW() END, reply_read_at = NULL
                FROM workouts w, users u, coach_clients cc
                WHERE c.id = ? AND w.id = c.workout_id AND w.user_email = ? AND u.email = w.user_email
                  AND cc.client_user_id = u.id AND cc.coach_user_id = c.coach_user_id AND cc.status = 'ACTIVE'
                """, body, body, commentId, email);
        if (written == 0) {
            written = jdbc.update("""
                    UPDATE coach_day_comments c
                    SET reply = ?, replied_at = CASE WHEN ?::text IS NULL THEN NULL ELSE NOW() END, reply_read_at = NULL
                    FROM coach_clients cc, users u
                    WHERE c.id = ? AND cc.id = c.coach_client_id AND cc.status = 'ACTIVE'
                      AND u.id = cc.client_user_id AND u.email = ?
                    """, body, body, commentId, email);
        }
        if (written == 0) throw new EntityNotFoundException("Comentario no encontrado");
    }

    /** Where the coach has an answer they have not read, newest first. What it says is read with its comment. */
    @Transactional(readOnly = true)
    public List<CommentReply> news(String coachEmail) {
        return jdbc.query("""
                WITH me AS (SELECT id FROM users WHERE email = ?)
                SELECT c.id, cc.id AS link_id, c.workout_id, NULL::date AS day, c.replied_at
                FROM workout_comments c
                JOIN workouts w ON w.id = c.workout_id
                JOIN users u ON u.email = w.user_email
                JOIN coach_clients cc ON cc.client_user_id = u.id AND cc.coach_user_id = c.coach_user_id
                WHERE c.coach_user_id = (SELECT id FROM me) AND cc.status = 'ACTIVE' AND cc.can_view_training
                  AND c.replied_at IS NOT NULL AND c.reply_read_at IS NULL
                UNION ALL
                SELECT c.id, cc.id, NULL, c.day, c.replied_at
                FROM coach_clients cc JOIN coach_day_comments c ON c.coach_client_id = cc.id
                WHERE cc.coach_user_id = (SELECT id FROM me) AND cc.status = 'ACTIVE'
                  AND c.replied_at IS NOT NULL AND c.reply_read_at IS NULL
                ORDER BY replied_at DESC LIMIT %d
                """.formatted(MAX_NEWS), (rs, n) -> new CommentReply(rs.getObject("id", UUID.class),
                rs.getObject("link_id", UUID.class), rs.getString("workout_id"), rs.getObject("day", LocalDate.class),
                rs.getTimestamp("replied_at").toInstant()), Emails.normalizeRequired(coachEmail));
    }

    /** The answer the coach has just had in front of them; one changed since then is still news. */
    @Transactional
    public void markRead(String coachEmail, UUID commentId, java.time.Instant repliedAt) {
        String email = Emails.normalizeRequired(coachEmail);
        java.sql.Timestamp seen = java.sql.Timestamp.from(repliedAt);
        jdbc.update("""
                UPDATE workout_comments SET reply_read_at = NOW()
                WHERE id = ? AND replied_at = ? AND reply_read_at IS NULL
                  AND coach_user_id = (SELECT id FROM users WHERE email = ?)
                """, commentId, seen, email);
        jdbc.update("""
                UPDATE coach_day_comments SET reply_read_at = NOW()
                WHERE id = ? AND replied_at = ? AND reply_read_at IS NULL AND coach_client_id IN (
                    SELECT cc.id FROM coach_clients cc JOIN users u ON u.id = cc.coach_user_id WHERE u.email = ?)
                """, commentId, seen, email);
    }
}
