package com.ascension.service;

import com.ascension.util.AppClock;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Most weeks do not change. For clients whose coach ticked «repeat every week» (for that client, or
 * for every client by default), an unprepared next week is this week repeated and published, from
 * Friday on, so the coach only opens the weeks that change. A client's own choice beats the default.
 * Nobody looks at it before it goes out: only what the athlete was given is repeated, never a draft,
 * and a week a program already fills is left to it.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class WeekAutoRepeat {
    private final JdbcTemplate jdbc;
    private final CoachWeekService weeks;

    @Scheduled(cron = "${app.coach.week-repeat-cron:0 0 6 * * *}")
    public void repeatDueWeeks() {
        LocalDate today = AppClock.today();
        if (today.getDayOfWeek().compareTo(DayOfWeek.FRIDAY) < 0) return;
        repeatFor(today.with(TemporalAdjusters.next(DayOfWeek.MONDAY)));
    }

    /** Repeats into {@code week} for every link that asks for it; one failure never stops the rest. */
    public int repeatFor(LocalDate week) {
        List<Map<String, Object>> due = jdbc.queryForList("""
                SELECT cc.id, u.email FROM coach_clients cc JOIN users u ON u.id = cc.coach_user_id
                JOIN coach_profiles cp ON cp.user_id = cc.coach_user_id
                WHERE cc.status = 'ACTIVE' AND cc.can_edit_training
                  AND COALESCE((cc.coaching_setup ->> 'repeatWeeks')::boolean, cp.repeat_weeks)
                  AND NOT EXISTS (SELECT 1 FROM coach_week_plans p WHERE p.link_id = cc.id AND p.week_start = ?)
                  AND EXISTS (SELECT 1 FROM coach_week_plans p WHERE p.link_id = cc.id AND p.week_start = ?
                    AND p.published_version IS NOT NULL)
                  AND NOT EXISTS (SELECT 1 FROM program_assignments a JOIN program_days d ON d.program_id = a.program_id
                    CROSS JOIN LATERAL (SELECT date_trunc('week', a.start_date)::date + (d.week - 1) * 7 + d.day_index - 1 AS day) t
                    WHERE a.coach_link_id = cc.id AND a.status = 'ACTIVE' AND t.day >= ? AND t.day < ?
                      AND t.day >= a.start_date AND (a.effective_until IS NULL OR t.day < a.effective_until))
                """, week, week.minusWeeks(1), week, week.plusWeeks(1));
        int done = 0;
        for (Map<String, Object> row : due) {
            try {
                weeks.repeatGiven((String) row.get("email"), (UUID) row.get("id"), week);
                done++;
            } catch (RuntimeException e) {
                log.warn("Week {} not repeated for link {}: {}", week, row.get("id"), e.getMessage());
            }
        }
        return done;
    }
}
