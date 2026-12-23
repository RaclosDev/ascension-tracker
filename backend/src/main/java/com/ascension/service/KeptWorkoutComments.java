package com.ascension.service;

import com.ascension.dto.WorkoutDTO;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The coach's comments on workouts, held while a restore replaces those workouts by the ones in the
 * backup. A comment goes back to the same workout, found by its id or else by its start time.
 */
final class KeptWorkoutComments {

    private record Comment(String workoutId, Long startedAt, UUID id, UUID coachId, String body,
                           Timestamp createdAt, Timestamp updatedAt, Timestamp readAt, String reply,
                           Timestamp repliedAt, Timestamp replyReadAt) {
    }

    private final JdbcTemplate jdbc;
    private final List<Comment> comments;
    private final Map<String, String> newIdByOldId = new HashMap<>();
    private final Map<Long, String> newIdByStart = new HashMap<>();

    private KeptWorkoutComments(JdbcTemplate jdbc, List<Comment> comments) {
        this.jdbc = jdbc;
        this.comments = comments;
    }

    static KeptWorkoutComments none(JdbcTemplate jdbc) {
        return new KeptWorkoutComments(jdbc, List.of());
    }

    static KeptWorkoutComments of(JdbcTemplate jdbc, String userEmail) {
        return new KeptWorkoutComments(jdbc, jdbc.query("""
                SELECT w.id AS workout_id, w.started_at, c.id, c.coach_user_id, c.body, c.created_at, c.updated_at,
                       c.read_at, c.reply, c.replied_at, c.reply_read_at
                FROM workout_comments c JOIN workouts w ON w.id = c.workout_id
                WHERE w.user_email = ?
                """, (rs, n) -> new Comment(rs.getString("workout_id"), rs.getObject("started_at", Long.class),
                rs.getObject("id", UUID.class), rs.getObject("coach_user_id", UUID.class), rs.getString("body"),
                rs.getTimestamp("created_at"), rs.getTimestamp("updated_at"), rs.getTimestamp("read_at"),
                rs.getString("reply"), rs.getTimestamp("replied_at"), rs.getTimestamp("reply_read_at")), userEmail));
    }

    void workoutRestored(WorkoutDTO backup, String newId) {
        if (comments.isEmpty()) return;
        if (backup.getId() != null) newIdByOldId.put(backup.getId(), newId);
        if (backup.getStartedAt() != null) newIdByStart.putIfAbsent(backup.getStartedAt(), newId);
    }

    /** Call once the restored workouts are in the database. */
    void putBack() {
        List<Object[]> rows = new ArrayList<>();
        for (Comment c : comments) {
            String workoutId = newIdByOldId.getOrDefault(c.workoutId(), newIdByStart.get(c.startedAt()));
            if (workoutId != null) {
                rows.add(new Object[]{c.id(), workoutId, c.coachId(), c.body(), c.createdAt(), c.updatedAt(),
                        c.readAt(), c.reply(), c.repliedAt(), c.replyReadAt()});
            }
        }
        if (rows.isEmpty()) return;
        jdbc.batchUpdate("""
                INSERT INTO workout_comments (id, workout_id, coach_user_id, body, created_at, updated_at, read_at,
                                              reply, replied_at, reply_read_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING
                """, rows);
    }
}
