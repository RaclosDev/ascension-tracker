package com.ascension.service;

import com.ascension.util.Emails;
import com.ascension.dto.CoachDtos.OwnComment;
import com.ascension.dto.CoachDtos.Person;
import com.ascension.dto.CoachDtos.WorkoutComment;
import com.ascension.dto.ProgramDtos.Exercise;
import com.ascension.dto.ProgramDtos.Session;
import com.ascension.dto.ProgramDtos.TodayDay;
import com.ascension.exception.EntityNotFoundException;
import com.ascension.service.CoachAccessPolicy.ClientAccess;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Prescribed versus done: each day of a program a coach assigned, next to the workout the client
 * logged for it, and the coach's comment on that workout. Every read and write is scoped to the
 * resolved {@link ClientAccess}: the assignment must belong to the link, and the workout to its client.
 */
@Service
public class CoachSessionService {

    private final JdbcTemplate jdbcTemplate;

    public CoachSessionService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    private record DayRow(UUID id, int week, int dayIndex, String name, String notes) {
    }

    private record Done(String id, String name, Long finishedAt, String origin, String comment,
                        int completedSets, int recordedSets) {
    }

    @Transactional(readOnly = true)
    public Optional<TodayDay> workoutPrescription(ClientAccess access, String workoutId) {
        requireClientWorkout(access, workoutId);
        return jdbcTemplate.query("""
                SELECT d.id, d.week, d.day_index, d.name, d.notes
                FROM workouts w
                JOIN program_days d ON d.id = w.program_day_id
                JOIN programs p ON p.id = d.program_id
                WHERE w.id = ? AND w.user_email = ? AND p.owner_user_id = ?
                  AND EXISTS (SELECT 1 FROM program_assignments a
                              WHERE a.program_id = p.id AND a.coach_link_id = ?)
                """, (rs, n) -> new DayRow(rs.getObject("id", UUID.class), rs.getInt("week"),
                rs.getInt("day_index"), rs.getString("name"), rs.getString("notes")),
                workoutId, access.clientEmail(), access.clientUserId(), access.linkId()).stream().findFirst()
                .map(day -> new TodayDay(day.id(), day.week(), day.dayIndex(), day.name(), day.notes(),
                        jdbcTemplate.query("""
                                SELECT * FROM program_exercises WHERE program_day_id = ? ORDER BY order_index
                                """, (rs, n) -> ProgramService.exercise(rs), day.id())));
    }

    @Transactional(readOnly = true)
    public List<Session> sessions(ClientAccess access, UUID assignmentId) {
        List<Map<String, Object>> found = jdbcTemplate.queryForList("""
                SELECT a.program_id, a.start_date, a.effective_until, a.ended_at FROM program_assignments a
                JOIN programs p ON p.id = a.program_id
                WHERE a.id = ? AND a.coach_link_id = ? AND p.owner_user_id = ?
                """, assignmentId, access.linkId(), access.clientUserId());
        if (found.isEmpty()) {
            throw new EntityNotFoundException("Programa no encontrado");
        }
        UUID programId = (UUID) found.get(0).get("program_id");
        LocalDate starts = ((java.sql.Date) found.get(0).get("start_date")).toLocalDate();
        java.sql.Date untilDate = (java.sql.Date) found.get(0).get("effective_until");
        LocalDate until = untilDate == null ? null : untilDate.toLocalDate();
        java.sql.Timestamp endedAt = (java.sql.Timestamp) found.get(0).get("ended_at");
        LocalDate cutoff = endedAt == null ? until : until == null || endedAt.toLocalDateTime().toLocalDate().isBefore(until)
                ? endedAt.toLocalDateTime().toLocalDate() : until;
        LocalDate firstMonday = ((java.sql.Date) found.get(0).get("start_date")).toLocalDate()
                .with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));

        List<DayRow> days = jdbcTemplate.query("""
                SELECT id, week, day_index, name, notes FROM program_days
                WHERE program_id = ? ORDER BY week, day_index
                """,
                (rs, n) -> new DayRow(rs.getObject("id", UUID.class), rs.getInt("week"), rs.getInt("day_index"),
                        rs.getString("name"), rs.getString("notes")),
                programId);

        Map<UUID, List<Exercise>> exercises = new LinkedHashMap<>();
        jdbcTemplate.query("""
                SELECT e.* FROM program_exercises e JOIN program_days d ON d.id = e.program_day_id
                WHERE d.program_id = ? ORDER BY e.program_day_id, e.order_index
                """, rs -> {
            exercises.computeIfAbsent(rs.getObject("program_day_id", UUID.class), k -> new ArrayList<>())
                    .add(ProgramService.exercise(rs));
        }, programId);

        // The latest workout logged for each day, with this coach's comment on it.
        Map<UUID, Done> done = new LinkedHashMap<>();
        jdbcTemplate.query("""
                SELECT DISTINCT ON (w.program_day_id) w.program_day_id, w.id, w.name, w.finished_at,
                       w.program_origin, c.body,
                       (SELECT COUNT(*) FROM workout_sets s JOIN workout_exercises e ON e.id = s.workout_exercise_id
                        WHERE e.workout_id = w.id AND s.completed) AS completed_sets,
                       (SELECT COUNT(*) FROM workout_sets s JOIN workout_exercises e ON e.id = s.workout_exercise_id
                        WHERE e.workout_id = w.id) AS recorded_sets
                FROM workouts w
                JOIN program_days d ON d.id = w.program_day_id
                LEFT JOIN workout_comments c ON c.workout_id = w.id AND c.coach_user_id = ?
                WHERE d.program_id = ? AND w.user_email = ?
                ORDER BY w.program_day_id, w.started_at DESC
                """, rs -> {
            long finishedAt = rs.getLong("finished_at");
            boolean unfinished = rs.wasNull();
            done.put(rs.getObject("program_day_id", UUID.class), new Done(rs.getString("id"), rs.getString("name"),
                    unfinished ? null : finishedAt, rs.getString("program_origin"), rs.getString("body"),
                    rs.getInt("completed_sets"), rs.getInt("recorded_sets")));
        }, access.coachUserId(), programId, access.clientEmail());

        // Publishing again gives the days new ids. A date already trained under an earlier copy is told there, with
        // its workout: here it would read as missed.
        Set<LocalDate> elsewhere = new HashSet<>(jdbcTemplate.queryForList("""
                SELECT DISTINCT date_trunc('week', a.start_date)::date + (d.week - 1) * 7 + d.day_index - 1
                FROM program_assignments a
                JOIN program_days d ON d.program_id = a.program_id
                JOIN workouts w ON w.program_day_id = d.id
                WHERE a.coach_link_id = ? AND a.id <> ? AND w.user_email = ?
                """, LocalDate.class, access.linkId(), assignmentId, access.clientEmail()));

        return days.stream().map(d -> {
            Done w = done.get(d.id());
            return new Session(d.id(), d.week(), d.dayIndex(),
                    firstMonday.plusWeeks(d.week() - 1L).plusDays(d.dayIndex() - 1L), d.name(), d.notes(),
                    exercises.getOrDefault(d.id(), List.of()),
                    w == null ? null : w.id(), w == null ? null : w.name(), w == null ? null : w.finishedAt(),
                    w == null ? null : w.origin(), w == null ? null : w.comment(),
                    w == null ? null : w.completedSets(), w == null ? null : w.recordedSets());
        }).filter(session -> session.workoutId() != null || (!elsewhere.contains(session.date()) && !session.date().isBefore(starts) &&
                (cutoff == null || session.date().isBefore(cutoff)))).toList();
    }

    @Transactional
    public void comment(ClientAccess access, String workoutId, String text) {
        requireClientWorkout(access, workoutId);
        jdbcTemplate.update("""
                INSERT INTO workout_comments (workout_id, coach_user_id, body) VALUES (?, ?, ?)
                ON CONFLICT (workout_id, coach_user_id) DO UPDATE SET body = EXCLUDED.body, updated_at = NOW()
                """, workoutId, access.coachUserId(), text.strip());
    }

    @Transactional(readOnly = true)
    public OwnComment comment(ClientAccess access, String workoutId) {
        requireClientWorkout(access, workoutId);
        return jdbcTemplate.query("""
                SELECT id, body, reply, replied_at FROM workout_comments WHERE workout_id = ? AND coach_user_id = ?
                """, (rs, n) -> new OwnComment(rs.getString("body"), rs.getObject("id", UUID.class),
                rs.getString("reply"), toInstant(rs.getTimestamp("replied_at"))),
                workoutId, access.coachUserId()).stream().findFirst().orElse(new OwnComment("", null, null, null));
    }

    @Transactional
    public void deleteComment(ClientAccess access, String workoutId) {
        requireClientWorkout(access, workoutId);
        jdbcTemplate.update("DELETE FROM workout_comments WHERE workout_id = ? AND coach_user_id = ?",
                workoutId, access.coachUserId());
    }

    /** Comments on one of the caller's own workouts; empty for a workout that is not theirs. */
    @Transactional(readOnly = true)
    public List<WorkoutComment> commentsFor(String email, String workoutId) {
        return jdbcTemplate.query("""
                SELECT c.id, c.body, c.updated_at, c.reply, u.name, u.email, u.picture,
                       EXISTS (SELECT 1 FROM coach_clients cc JOIN users cu ON cu.id = cc.client_user_id
                               WHERE cu.email = w.user_email AND cc.coach_user_id = c.coach_user_id
                                 AND cc.status = 'ACTIVE') AS can_reply
                FROM workout_comments c
                JOIN workouts w ON w.id = c.workout_id
                JOIN coach_public_profiles u ON u.id = c.coach_user_id
                WHERE c.workout_id = ? AND w.user_email = ?
                ORDER BY c.updated_at
                """,
                (rs, n) -> new WorkoutComment(
                        new Person(rs.getString("name"), rs.getString("email"), rs.getString("picture")),
                        rs.getString("body"), toInstant(rs.getTimestamp("updated_at")), rs.getObject("id", UUID.class),
                        rs.getString("reply"), rs.getBoolean("can_reply")),
                workoutId, Emails.normalize(email));
    }

    private void requireClientWorkout(ClientAccess access, String workoutId) {
        Boolean owns = jdbcTemplate.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM workouts WHERE id = ? AND user_email = ?)",
                Boolean.class, workoutId, access.clientEmail());
        if (!Boolean.TRUE.equals(owns)) {
            throw new EntityNotFoundException("Entrenamiento no encontrado");
        }
    }

    private static java.time.Instant toInstant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }

}
