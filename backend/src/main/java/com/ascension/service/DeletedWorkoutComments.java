package com.ascension.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * The coaches' comments on a workout its owner has just deleted. The app can undo that by sending the
 * workout again: it comes back with another id, and its comments with it.
 */
@Component
public class DeletedWorkoutComments {

    private final JdbcTemplate jdbc;

    public DeletedWorkoutComments(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Call before the workout goes: its comments go with it. */
    void keep(String userEmail, String workoutId) {
        jdbc.update("""
                INSERT INTO deleted_workout_comments
                    (id, workout_id, user_email, coach_user_id, body, created_at, updated_at, read_at, reply, replied_at, reply_read_at)
                SELECT c.id, c.workout_id, w.user_email, c.coach_user_id, c.body, c.created_at, c.updated_at, c.read_at,
                       c.reply, c.replied_at, c.reply_read_at
                FROM workout_comments c JOIN workouts w ON w.id = c.workout_id
                WHERE w.id = ? AND w.user_email = ?
                ON CONFLICT DO NOTHING
                """, workoutId, userEmail);
    }

    /** Call once the workout that takes the place of the deleted one is in the database. */
    void putBack(String userEmail, String deletedId, String newId) {
        jdbc.update("""
                WITH kept AS (
                    DELETE FROM deleted_workout_comments
                    WHERE user_email = ? AND workout_id = ? AND deleted_at > now() - interval '1 hour' RETURNING *
                )
                INSERT INTO workout_comments (id, workout_id, coach_user_id, body, created_at, updated_at, read_at, reply, replied_at, reply_read_at)
                SELECT id, ?, coach_user_id, body, created_at, updated_at, read_at, reply, replied_at, reply_read_at FROM kept
                ON CONFLICT DO NOTHING
                """, userEmail, deletedId, newId);
    }

    @Scheduled(fixedDelayString = "PT15M", initialDelayString = "PT3M")
    public void forgetOld() {
        jdbc.update("DELETE FROM deleted_workout_comments WHERE deleted_at < now() - interval '1 hour'");
    }
}
