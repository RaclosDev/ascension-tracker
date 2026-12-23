package com.ascension.service;

import com.ascension.util.Emails;
import com.ascension.dto.ProgramDtos.Exercise;
import com.ascension.dto.ProgramDtos.TodayDay;
import com.ascension.dto.ProgramDtos.TodayPlan;
import com.ascension.exception.EntityNotFoundException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * The client's side of assigned programs: what is prescribed for a date, and the ownership check
 * used when a workout claims a prescribed day. Everything is scoped to the caller's own copies.
 * Weeks follow the calendar: week 1 is the Monday-to-Sunday week holding the start date, and
 * {@code dayIndex} is the weekday (1 = Monday), as in the coach's program builder.
 */
@Service
public class ClientProgramService {

    private final JdbcTemplate jdbcTemplate;
    private final ProgramSchedule schedule;

    public ClientProgramService(JdbcTemplate jdbcTemplate, ProgramSchedule schedule) {
        this.jdbcTemplate = jdbcTemplate;
        this.schedule = schedule;
    }

    /** {@code endedOn} is the day the assignment was closed, or null while it is still open. */
    private record Active(String email, UUID assignmentId, UUID programId, UUID linkId, String programName, String coachName,
                          LocalDate startDate, LocalDate effectiveUntil, LocalDate endedOn, Instant createdAt,
                          int weeks, String notes) {

        /**
         * An open assignment applies from its start on (before it, as upcoming). A closed one still applies to
         * the days it ran before it was closed, unless a later assignment on the same link already took over.
         * Closing a program therefore never rewrites what the days before it were.
         */
        boolean inForceOn(LocalDate date, List<Active> all) {
            if (effectiveUntil != null && !effectiveUntil.isAfter(date)) return false;
            if (endedOn == null) return true;
            if (startDate.isAfter(date) || !date.isBefore(endedOn)) return false;
            return all.stream().noneMatch(later -> later.replaces(this, date));
        }

        private boolean replaces(Active other, LocalDate date) {
            boolean later = startDate.isAfter(other.startDate)
                    || (startDate.equals(other.startDate) && createdAt.isAfter(other.createdAt));
            return later && Objects.equals(linkId, other.linkId) && !startDate.isAfter(date)
                    && (effectiveUntil == null || effectiveUntil.isAfter(date))
                    && (endedOn == null || date.isBefore(endedOn));
        }
    }

    /** The assignments that may apply on some day of {@code from..to}, newest first. */
    private List<Active> assignments(String email, LocalDate from, LocalDate to) {
        return assignments(List.of(Emails.normalize(email)), from, to);
    }

    /** The same for several users in one query; each row says whose it is, newest first per user. */
    private List<Active> assignments(Collection<String> emails, LocalDate from, LocalDate to) {
        if (emails.isEmpty()) return List.of();
        String marks = String.join(",", java.util.Collections.nCopies(emails.size(), "?"));
        List<Object> args = new ArrayList<>(emails);
        args.addAll(List.of(from, from, to));
        return jdbcTemplate.query("""
                SELECT u.email, a.id, a.program_id, a.coach_link_id, p.name, p.weeks, p.notes, a.start_date,
                       a.effective_until, a.created_at,
                       CASE WHEN a.status = 'ENDED' THEN CAST(a.ended_at AS date) END AS ended_on,
                       c.name AS coach_name
                FROM program_assignments a
                JOIN programs p ON p.id = a.program_id
                JOIN users u ON u.id = a.client_user_id
                LEFT JOIN coach_public_profiles c ON c.id = a.coach_user_id
                WHERE u.email IN (%s) AND p.owner_user_id = u.id
                  AND (a.effective_until IS NULL OR a.effective_until > ?)
                  AND (a.status = 'ACTIVE' OR (CAST(a.ended_at AS date) > ? AND a.start_date <= ?))
                ORDER BY a.start_date DESC, a.created_at DESC
                """.formatted(marks),
                (rs, n) -> new Active(rs.getString("email"), rs.getObject("id", UUID.class), rs.getObject("program_id", UUID.class),
                        rs.getObject("coach_link_id", UUID.class), rs.getString("name"), rs.getString("coach_name"),
                        rs.getObject("start_date", LocalDate.class), rs.getObject("effective_until", LocalDate.class),
                        rs.getObject("ended_on", LocalDate.class), rs.getTimestamp("created_at").toInstant(),
                        rs.getInt("weeks"), rs.getString("notes")),
                args.toArray());
    }

    @Transactional(readOnly = true)
    public List<TodayPlan> today(String email, LocalDate date) {
        List<Active> all = assignments(email, date, date);
        return all.stream().filter(a -> a.inForceOn(date, all)).map(a -> plan(email, a, date)).toList();
    }

    /** True when {@code date} is eaten as a training day: see {@link #fuelDays}. */
    @Transactional(readOnly = true)
    public boolean isTrainingDay(String email, LocalDate date) {
        return fuelDays(email, date, date).contains(date);
    }

    /**
     * The days of {@code from..to} that take the training-day food targets: those with a prescribed session and
     * those with a workout logged. The client's diary and the coach's read it from here, so both name a day alike.
     */
    @Transactional(readOnly = true)
    public Set<LocalDate> fuelDays(String email, LocalDate from, LocalDate to) {
        List<String> one = List.of(Emails.normalize(email));
        return fuelDays(trainingDays(one, from, to), one, from, to).getOrDefault(one.getFirst(), Set.of());
    }

    /**
     * {@link #fuelDays(String, LocalDate, LocalDate)} for several users in one more query, from the prescribed
     * days {@link #trainingDays} gave. A logged workout only counts when every coach who sees the client's food
     * may see their training too: the day type must not tell a coach what was not shared.
     */
    @Transactional(readOnly = true)
    public Map<String, Set<LocalDate>> fuelDays(Map<String, Set<LocalDate>> prescribed, Collection<String> emails,
                                                LocalDate from, LocalDate to) {
        Map<String, Set<LocalDate>> result = new HashMap<>();
        prescribed.forEach((email, days) -> result.put(email, new HashSet<>(days)));
        if (emails.isEmpty()) return result;
        // Wide enough for any time zone; the exact day is settled in the client's own.
        long low = from.minusDays(1).atStartOfDay(ZoneOffset.UTC).toEpochSecond();
        long high = to.plusDays(2).atStartOfDay(ZoneOffset.UTC).toEpochSecond();
        List<Object> args = new ArrayList<>(emails.stream().map(Emails::normalize).distinct().toList());
        String marks = String.join(",", java.util.Collections.nCopies(args.size(), "?"));
        args.addAll(List.of(low * 1000, high * 1000, low, high));
        jdbcTemplate.query("""
                SELECT DISTINCT w.user_email, (to_timestamp(CASE WHEN w.started_at > 100000000000
                           THEN w.started_at / 1000 ELSE w.started_at END) AT TIME ZONE z.zone)::date AS day
                FROM (SELECT u.email, MIN(cc.review_zone) AS zone FROM coach_clients cc
                      JOIN users u ON u.id = cc.client_user_id
                      WHERE u.email IN (%s) AND cc.status = 'ACTIVE' AND cc.can_view_nutrition
                      GROUP BY u.email HAVING bool_and(cc.can_view_training)) z
                JOIN workouts w ON w.user_email = z.email
                WHERE (w.started_at >= ? AND w.started_at < ?) OR (w.started_at >= ? AND w.started_at < ?)
                """.formatted(marks), rs -> {
            LocalDate day = rs.getObject("day", LocalDate.class);
            if (!day.isBefore(from) && !day.isAfter(to)) {
                result.computeIfAbsent(rs.getString("user_email"), k -> new HashSet<>()).add(day);
            }
        }, args.toArray());
        return result;
    }

    /**
     * The days of {@code from..to} on which the program in force that day prescribes a session, for several
     * users at once, in two queries whatever their number. A day is judged by the program that applied then, not
     * by the one that is active now. The keys are the emails as stored (normalised); users without one are left out.
     */
    @Transactional(readOnly = true)
    public Map<String, Set<LocalDate>> trainingDays(Collection<String> emails, LocalDate from, LocalDate to) {
        List<Active> found = assignments(emails.stream().map(Emails::normalize).distinct().toList(), from, to);
        Map<String, Set<LocalDate>> result = new HashMap<>();
        if (found.isEmpty()) return result;
        Map<UUID, Set<Integer>> slots = new HashMap<>();
        List<UUID> programIds = found.stream().map(Active::programId).distinct().toList();
        String marks = String.join(",", java.util.Collections.nCopies(programIds.size(), "?"));
        jdbcTemplate.query("SELECT program_id, week, day_index FROM program_days WHERE program_id IN (" + marks + ")",
                rs -> {
                    slots.computeIfAbsent(rs.getObject("program_id", UUID.class), k -> new HashSet<>())
                            .add(rs.getInt("week") * 10 + rs.getInt("day_index"));
                }, programIds.toArray());
        // Newest first within each user, as the single-user query returns them.
        Map<String, List<Active>> byUser = new LinkedHashMap<>();
        for (Active a : found) byUser.computeIfAbsent(a.email(), k -> new ArrayList<>()).add(a);
        byUser.forEach((user, all) -> {
            for (LocalDate date = from; !date.isAfter(to); date = date.plusDays(1)) {
                LocalDate day = date;
                for (Active a : all) {
                    if (day.isBefore(a.startDate()) || !a.inForceOn(day, all)) continue;
                    LocalDate firstMonday = a.startDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
                    int week = (int) (ChronoUnit.DAYS.between(firstMonday, day) / 7) + 1;
                    if (week <= a.weeks() && slots.getOrDefault(a.programId(), Set.of())
                            .contains(week * 10 + day.getDayOfWeek().getValue())) {
                        result.computeIfAbsent(user, k -> new HashSet<>()).add(day);
                    }
                }
            }
        });
        return result;
    }

    /** True when the day belongs to an assigned program copy this user owns. */
    @Transactional(readOnly = true)
    public boolean ownsProgramDay(String email, UUID programDayId) {
        Boolean owns = jdbcTemplate.queryForObject("""
                SELECT EXISTS (
                    SELECT 1 FROM program_days d
                    JOIN programs p ON p.id = d.program_id
                    JOIN users u ON u.id = p.owner_user_id
                    WHERE d.id = ? AND u.email = ? AND NOT p.is_library)
                """, Boolean.class, programDayId, Emails.normalize(email));
        return Boolean.TRUE.equals(owns);
    }

    /** The client stops following a program; the copy stays theirs. */
    @Transactional
    public void end(String email, UUID assignmentId) {
        List<UUID> links = jdbcTemplate.queryForList("""
                SELECT coach_link_id FROM program_assignments
                WHERE id = ? AND status = 'ACTIVE' AND (effective_until IS NULL OR effective_until > CURRENT_DATE)
                  AND client_user_id = (SELECT id FROM users WHERE email = ?)
                """, UUID.class, assignmentId, Emails.normalize(email));
        if (links.isEmpty()) {
            throw new EntityNotFoundException("Programa no encontrado");
        }
        if (links.getFirst() != null) schedule.lock(links.getFirst());
        if (schedule.end(assignmentId) == 0) throw new EntityNotFoundException("Programa no encontrado");
    }

    private TodayPlan plan(String email, Active a, LocalDate date) {
        if (date.isBefore(a.startDate())) {
            return new TodayPlan(a.assignmentId(), a.programId(), a.programName(), a.coachName(), a.startDate(),
                    a.weeks(), "UPCOMING", null, null, null, null, List.of(), a.notes());
        }
        LocalDate firstMonday = a.startDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        int week = (int) (ChronoUnit.DAYS.between(firstMonday, date) / 7) + 1;
        if (week > a.weeks()) {
            return new TodayPlan(a.assignmentId(), a.programId(), a.programName(), a.coachName(), a.startDate(),
                    a.weeks(), "FINISHED", null, null, null, null, List.of(), a.notes());
        }
        int dayIndex = date.getDayOfWeek().getValue();
        LocalDate monday = firstMonday.plusWeeks(week - 1L);
        Map<LocalDate, String> done = done(email, a, monday);
        TodayDay day = jdbcTemplate.query("""
                SELECT id, name, notes FROM program_days WHERE program_id = ? AND week = ? AND day_index = ?
                """,
                (rs, n) -> new TodayDay(rs.getObject("id", UUID.class), week, dayIndex, rs.getString("name"),
                        rs.getString("notes"), exercises(rs.getObject("id", UUID.class))),
                a.programId(), week, dayIndex).stream().findFirst().orElse(null);
        String completed = day == null ? null : done.get(date);
        List<TodayDay> otherDays = jdbcTemplate.query("""
                SELECT d.id, d.day_index, d.name, d.notes FROM program_days d
                WHERE d.program_id = ? AND d.week = ? AND d.day_index <> ?
                ORDER BY d.day_index
                """,
                (rs, n) -> new TodayDay(rs.getObject("id", UUID.class), week, rs.getInt("day_index"),
                        rs.getString("name"), rs.getString("notes"), List.of()),
                a.programId(), week, dayIndex);
        List<TodayDay> validDays = otherDays.stream().filter(d -> {
            LocalDate scheduled = monday.plusDays(d.dayIndex() - 1L);
            return !done.containsKey(scheduled) && !scheduled.isBefore(a.startDate()) &&
                    (a.effectiveUntil() == null || scheduled.isBefore(a.effectiveUntil()));
        }).map(d -> new TodayDay(d.id(), d.week(), d.dayIndex(), d.name(), d.notes(), exercises(d.id()))).toList();
        return new TodayPlan(a.assignmentId(), a.programId(), a.programName(), a.coachName(), a.startDate(),
                a.weeks(), "ACTIVE", week, dayIndex, day, completed, validDays, a.notes());
    }

    /**
     * The latest workout that carried out each scheduled day of the week of {@code monday}. Publishing again gives
     * the days new ids: what was done under an earlier copy from the same coach counts for the same date.
     */
    private Map<LocalDate, String> done(String email, Active a, LocalDate monday) {
        Map<LocalDate, String> done = new HashMap<>();
        jdbcTemplate.query("""
                SELECT s.day, s.id FROM (
                    SELECT date_trunc('week', p.start_date)::date + (d.week - 1) * 7 + d.day_index - 1 AS day,
                           w.id, w.started_at, p.id = ? AS own
                    FROM program_assignments p
                    JOIN program_days d ON d.program_id = p.program_id
                    JOIN workouts w ON w.program_day_id = d.id
                    WHERE (p.id = ? OR p.coach_link_id = ?) AND w.user_email = ?) s
                WHERE s.day >= ? AND s.day < ?
                ORDER BY s.own DESC, s.started_at DESC
                """, rs -> {
            done.putIfAbsent(rs.getObject("day", LocalDate.class), rs.getString("id"));
        }, a.assignmentId(), a.assignmentId(), a.linkId(), Emails.normalize(email), monday, monday.plusWeeks(1));
        return done;
    }

    private List<Exercise> exercises(UUID programDayId) {
        return jdbcTemplate.query("SELECT * FROM program_exercises WHERE program_day_id = ? ORDER BY order_index",
                (rs, n) -> ProgramService.exercise(rs), programDayId);
    }

}
