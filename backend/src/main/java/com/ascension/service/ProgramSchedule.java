package com.ascension.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.UUID;

@Component
public class ProgramSchedule {
    private final JdbcTemplate jdbc;

    public ProgramSchedule(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void lock(UUID linkId) {
        jdbc.queryForObject("SELECT id FROM coach_clients WHERE id = ? FOR UPDATE", UUID.class, linkId);
    }

    /** For giving a client something new: the link may have ended while this request waited for the lock. */
    public void lockActive(UUID linkId) {
        if (jdbc.queryForList("SELECT id FROM coach_clients WHERE id = ? AND status = 'ACTIVE' FOR UPDATE",
                UUID.class, linkId).isEmpty()) {
            throw new com.ascension.exception.EntityNotFoundException("Atleta no encontrado");
        }
    }

    /** The link is over: all it gave stops at once, with nothing coming back in its place. */
    public void endAll(UUID linkId) {
        lock(linkId);
        jdbc.update("""
                UPDATE program_assignments SET status = 'ENDED', ended_at = NOW()
                WHERE coach_link_id = ? AND status = 'ACTIVE'
                """, linkId);
        jdbc.update("""
                UPDATE coach_week_plans SET published_version = NULL, assignment_id = NULL
                WHERE link_id = ? AND week_start >= date_trunc('week', CURRENT_DATE)::date
                """, linkId);
    }

    // Caller holds the link lock. Cancelling an upcoming plan reconnects the previous interval.
    public int end(UUID assignmentId) {
        List<LocalDate> afterOwnWeek = jdbc.queryForList(
                "SELECT week_start + 7 FROM coach_week_plans WHERE assignment_id = ?", LocalDate.class, assignmentId);
        int changed = jdbc.update("""
                UPDATE program_assignments SET status = 'ENDED', ended_at = NOW()
                WHERE id = ? AND status = 'ACTIVE'
                """, assignmentId);
        // A week written by hand gives back its own seven days: the ones after it are not its to change.
        LocalDate next = afterOwnWeek.isEmpty() ? null : afterOwnWeek.getFirst();
        if (changed > 0 && next != null) giveBack(assignmentId, next);
        if (changed > 0) jdbc.update("""
                UPDATE coach_week_plans SET published_version = NULL, assignment_id = NULL
                WHERE assignment_id = ? AND week_start >= date_trunc('week', CURRENT_DATE)::date
                """, assignmentId);
        jdbc.update("""
                UPDATE program_assignments previous SET effective_until = LEAST(CAST(? AS date), (
                    SELECT MIN(next.start_date) FROM program_assignments next
                    WHERE next.coach_link_id = previous.coach_link_id AND next.status = 'ACTIVE'
                      AND next.start_date > previous.start_date))
                FROM program_assignments cancelled
                WHERE cancelled.id = ? AND cancelled.start_date > CURRENT_DATE
                  AND previous.coach_link_id = cancelled.coach_link_id AND previous.status = 'ACTIVE'
                  AND previous.effective_until = cancelled.start_date
                """, next, assignmentId);
        return changed;
    }

    /**
     * The program that began in the very week of this one ended when it was published, through every time it was
     * published: it is in force again for those days. The weeks it had after them have been going on by themselves.
     */
    private void giveBack(UUID weekId, LocalDate next) {
        jdbc.update("""
                WITH RECURSIVE replaced AS (
                    SELECT a.id, a.coach_link_id, a.start_date, a.created_at, true AS by_hand
                    FROM program_assignments a WHERE a.id = ? AND a.start_date > CURRENT_DATE
                    UNION
                    SELECT o.id, o.coach_link_id, o.start_date, o.created_at, p.weeks = 1 AND p.source_program_id IS NULL
                    FROM replaced r JOIN program_assignments o ON o.coach_link_id = r.coach_link_id
                      AND o.status = 'ENDED' AND o.ended_at = r.created_at AND o.id <> r.id
                      AND o.start_date >= r.start_date AND o.start_date < ?
                    JOIN programs p ON p.id = o.program_id WHERE r.by_hand)
                UPDATE program_assignments SET status = 'ACTIVE', ended_at = NULL, effective_until = LEAST(effective_until, ?)
                WHERE id IN (SELECT id FROM replaced WHERE NOT by_hand)
                """, weekId, next, next);
    }

    /** {@code weeks} is how long the new plan lasts: what was scheduled to start inside it is replaced. */
    public LocalDate prepare(UUID linkId, LocalDate startDate, int weeks) {
        LocalDate end = startDate.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).plusWeeks(weeks);
        // Replacing those weeks is explicit in the publication confirmation. Past copies remain intact.
        jdbc.update("""
                UPDATE program_assignments SET status = 'ENDED', ended_at = NOW()
                WHERE coach_link_id = ? AND status = 'ACTIVE'
                  AND ((start_date >= ? AND start_date < ?) OR (start_date < ? AND ? <= CURRENT_DATE))
                """, linkId, startDate, end, startDate, startDate);
        jdbc.update("""
                UPDATE program_assignments SET effective_until = ?
                WHERE coach_link_id = ? AND status = 'ACTIVE' AND start_date < ?
                  AND (effective_until IS NULL OR effective_until > ?)
                """, startDate, linkId, startDate, startDate);
        // Ended, or left with only its first days: the athlete no longer has the week as it was written.
        jdbc.update("""
                UPDATE coach_week_plans wp SET published_version = NULL, assignment_id = NULL
                WHERE wp.link_id = ? AND wp.week_start >= date_trunc('week', CURRENT_DATE)::date
                  AND EXISTS (SELECT 1 FROM program_assignments pa WHERE pa.id = wp.assignment_id
                    AND (pa.status = 'ENDED' OR pa.effective_until < wp.week_start + 7))
                """, linkId);
        return jdbc.queryForObject("""
                SELECT MIN(start_date) FROM program_assignments
                WHERE coach_link_id = ? AND status = 'ACTIVE' AND start_date > ?
                """, LocalDate.class, linkId, startDate);
    }
}
