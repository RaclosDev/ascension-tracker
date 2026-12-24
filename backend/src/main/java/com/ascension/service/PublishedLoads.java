package com.ascension.service;

import com.ascension.dto.CoachWeekDtos.Content;
import com.ascension.dto.CoachWeekDtos.Saved;
import com.ascension.dto.PrescriptionDtos.Load;
import com.ascension.dto.PrescriptionDtos.Prescription;
import com.ascension.dto.PrescriptionDtos.SetTarget;
import com.ascension.dto.ProgramDtos.Day;
import com.ascension.dto.ProgramDtos.Exercise;
import com.ascension.dto.ProgramDtos.Program;
import com.ascension.util.AppClock;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.UnaryOperator;

/**
 * The kilos of the percentages an athlete already has. They are worked out when a copy is given and kept in it,
 * so they stay as they were until someone asks for them to follow the training max of today.
 */
@Component
@RequiredArgsConstructor
class PublishedLoads {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String PERCENT = "'$.**.mode ? (@ == \"PERCENT_TM\")'";
    private final JdbcTemplate jdbc;
    private final PrescriptionService prescriptions;

    /**
     * An exercise still to be trained whose kilos come from another training max, with the ones it would have now.
     * {@code ownWeek} is the week written by hand it was published from, null when it comes from a program.
     */
    record Outdated(UUID exerciseId, Prescription renewed, LocalDate week, String programName, LocalDate ownWeek,
                    boolean edited) { }

    List<Outdated> outdated(UUID linkId) {
        LocalDate today = AppClock.today();
        var maxes = prescriptions.maxes(linkId);
        List<Outdated> found = new ArrayList<>();
        // What was trained under an earlier copy counts for the same date, as the athlete's app has it.
        jdbc.query("""
                SELECT e.id, e.prescription::text AS prescription, date_trunc('week', t.day)::date AS week, p.name,
                       wp.week_start, wp.published_version IS DISTINCT FROM wp.version AS edited
                FROM program_assignments a JOIN programs p ON p.id = a.program_id
                JOIN program_days d ON d.program_id = p.id
                JOIN program_exercises e ON e.program_day_id = d.id
                CROSS JOIN LATERAL (SELECT date_trunc('week', a.start_date)::date + (d.week - 1) * 7 + d.day_index - 1 AS day) t
                LEFT JOIN coach_week_plans wp ON wp.assignment_id = a.id
                WHERE a.coach_link_id = ? AND a.status = 'ACTIVE' AND t.day >= ? AND t.day >= a.start_date
                  AND (a.effective_until IS NULL OR t.day < a.effective_until)
                  AND jsonb_path_exists(e.prescription, %s)
                  AND NOT EXISTS (SELECT 1 FROM program_assignments b JOIN program_days bd ON bd.program_id = b.program_id
                    JOIN workouts w ON w.program_day_id = bd.id
                    WHERE b.coach_link_id = a.coach_link_id
                      AND date_trunc('week', b.start_date)::date + (bd.week - 1) * 7 + bd.day_index - 1 = t.day)
                ORDER BY t.day, e.order_index
                """.formatted(PERCENT), rs -> {
            Prescription renewed = prescriptions.renewed(
                    JSON.readValue(rs.getString("prescription"), Prescription.class), maxes);
            LocalDate own = rs.getObject("week_start", LocalDate.class);
            if (renewed != null) found.add(new Outdated(rs.getObject("id", UUID.class), renewed,
                    rs.getObject("week", LocalDate.class), rs.getString("name"), own,
                    own != null && rs.getBoolean("edited")));
        }, linkId, today);
        return found;
    }

    /** In the copies themselves: the athlete keeps the same plan, its dates and all that is already done. */
    void renew(List<Outdated> outdated) {
        jdbc.batchUpdate("UPDATE program_exercises SET prescription = CAST(? AS jsonb) WHERE id = ?",
                outdated.stream().map(o -> new Object[]{JSON.writeValueAsString(o.renewed()), o.exerciseId()}).toList());
    }

    /** The weeks as the coach should read them: published, with the kilos the athlete has; a draft, with none yet. */
    List<Saved> shown(List<Saved> weeks) {
        List<Saved> given = weeks.stream().filter(week -> week.assignmentId() != null
                && Objects.equals(week.publishedVersion(), week.version()) && hasPercent(week.content().program())).toList();
        Map<String, Prescription> kept = new HashMap<>();
        if (!given.isEmpty()) jdbc.query("""
                SELECT a.id, d.day_index, e.order_index, e.prescription::text AS prescription
                FROM program_assignments a JOIN program_days d ON d.program_id = a.program_id
                JOIN program_exercises e ON e.program_day_id = d.id
                WHERE a.id IN (%s) AND e.prescription IS NOT NULL
                """.formatted(String.join(",", java.util.Collections.nCopies(given.size(), "?"))), rs -> {
            kept.put(slot(rs.getObject("id", UUID.class), rs.getInt("day_index"), rs.getInt("order_index")),
                    JSON.readValue(rs.getString("prescription"), Prescription.class));
        }, given.stream().map(Saved::assignmentId).toArray());
        return weeks.stream().map(week -> {
            Program program = withoutKilos(week.content().program());
            if (given.contains(week)) program = map(program, (day, i, p) ->
                    given(p, kept.get(slot(week.assignmentId(), day.dayIndex(), i))));
            Content own = week.content();
            return new Saved(week.linkId(), week.weekStart(),
                    new Content(program, own.privateNotes(), own.intent(), own.decision()), week.version(),
                    week.assignmentId(), week.publishedVersion(), week.updatedAt(), week.linkedFrom());
        }).toList();
    }

    static boolean hasPercent(Program program) {
        return program.days().stream().flatMap(day -> day.exercises().stream()).map(Exercise::prescription)
                .filter(Objects::nonNull).anyMatch(p -> percent(p.load())
                        || (p.sets() != null && p.sets().stream().anyMatch(set -> percent(set.load()))));
    }

    /** What the coach wrote, without what a publication worked out of it. */
    static Program withoutKilos(Program program) {
        return map(program, (day, i, p) -> each(p, load -> load == null || (load.resolvedKg() == null
                && load.referenceKg() == null && load.referenceDate() == null) ? load
                : new Load(load.mode(), load.amount(), load.unit(), load.lift(), load.increment(), null, null, null)));
    }

    private static Prescription given(Prescription written, Prescription kept) {
        if (kept == null) return written;
        int sets = written.sets() == null ? 0 : written.sets().size();
        if (sets != (kept.sets() == null ? 0 : kept.sets().size())) return written;
        List<SetTarget> targets = new ArrayList<>();
        for (int i = 0; i < sets; i++) {
            SetTarget set = written.sets().get(i);
            targets.add(withLoad(set, percent(set.load()) ? kept.sets().get(i).load() : set.load()));
        }
        return new Prescription(percent(written.load()) ? kept.load() : written.load(),
                written.sets() == null ? null : targets);
    }

    static Prescription each(Prescription p, UnaryOperator<Load> change) {
        return new Prescription(change.apply(p.load()), p.sets() == null ? null
                : p.sets().stream().map(set -> withLoad(set, change.apply(set.load()))).toList());
    }

    private static SetTarget withLoad(SetTarget set, Load load) {
        return new SetTarget(set.kind(), set.reps(), set.rpe(), set.rir(), load, set.notes(), set.repsMax());
    }

    static boolean percent(Load load) {
        return load != null && "PERCENT_TM".equals(load.mode());
    }

    private static String slot(UUID assignment, int day, int order) {
        return assignment + ":" + day + ":" + order;
    }

    private interface Change {
        Prescription apply(Day day, int order, Prescription prescription);
    }

    private static Program map(Program program, Change change) {
        List<Day> days = program.days().stream().map(day -> {
            List<Exercise> exercises = new ArrayList<>();
            for (int i = 0; i < day.exercises().size(); i++) {
                Exercise e = day.exercises().get(i);
                exercises.add(e.prescription() == null ? e : new Exercise(e.exerciseId(), e.exerciseName(),
                        e.variantGrip(), e.variantMachine(), e.sets(), e.repsMin(), e.repsMax(), e.targetRpe(),
                        e.targetRir(), e.restSeconds(), e.loadHint(), e.supersetGroup(), e.notes(),
                        change.apply(day, i, e.prescription())));
            }
            return new Day(day.week(), day.dayIndex(), day.name(), day.notes(), exercises);
        }).toList();
        return new Program(program.id(), program.name(), program.notes(), program.weeks(), days,
                program.updatedAt(), program.status());
    }
}
