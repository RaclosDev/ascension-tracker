package com.ascension.service;

import com.ascension.dto.CoachWeekReviewDtos.Food;
import com.ascension.dto.CoachWeekReviewDtos.Level;
import com.ascension.dto.CoachWeekReviewDtos.Reason;
import com.ascension.dto.CoachWeekReviewDtos.Row;
import com.ascension.dto.CoachWeekReviewDtos.Signal;
import com.ascension.dto.CoachWeekReviewDtos.Steps;
import com.ascension.dto.CoachWeekReviewDtos.Training;
import com.ascension.dto.CoachWeekReviewDtos.Week;
import com.ascension.dto.CoachWeekReviewDtos.Weight;
import com.ascension.dto.MacrosDTO;
import com.ascension.util.AppClock;
import com.ascension.util.Emails;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * The coach's Monday review: per client, what they did in one week (Monday to Sunday) and a traffic light
 * that says why. Only what each client shares with this coach is read, the day in progress never counts as
 * missed, and a paused client or one who started that week is grey instead of red. Thresholds:
 * <ul>
 *   <li>Logging: red after 7 days without logging anything, amber after 3.</li>
 *   <li>Sessions: green when all or all but one were done, red when none, amber in between.</li>
 *   <li>Steps against the coach's goal: green from 90 %, amber from 70 %, red under it.</li>
 *   <li>Days with food logged: green from 70 % of the days gone by, amber from 40 %, red under it.</li>
 *   <li>Average kcal of the days logged against the plan: green within 10 %, amber within 25 %, red beyond.
 *       A day without food is a day without data, not a bad day.</li>
 *   <li>Weight, when there is a goal more than 1 kg away: green when it moves towards it 0.25-1 % of the weight a
 *       week; amber when flat, faster than 1 % or up to 0.5 % away from it; red when it moves away more.</li>
 *   <li>Check-in due that week and not sent: amber.</li>
 * </ul>
 * The last full week is the one behind the coach's alerts: in it the days without logging and the weeks without
 * a check-in are counted to today, the same figures as in the client list.
 * Like the client list's traffic light, it is a summary and is not written to the access log.
 */
@Service
public class CoachWeekReviewService {

    static final double SLOW_PERCENT = 0.25;
    /** Under this a wrong turn is within what the scale swings on its own: 0.2 kg on 60 kg is not an alarm. */
    static final double AWAY_PERCENT = 0.5;
    static final double FAST_PERCENT = 1.0;
    static final double NEAR_GOAL_KG = 1.0;

    private final JdbcTemplate jdbc;
    private final ClientProgramService programs;
    private final MacroCalculatorService macros;

    public CoachWeekReviewService(JdbcTemplate jdbc, ClientProgramService programs, MacroCalculatorService macros) {
        this.jdbc = jdbc;
        this.programs = programs;
        this.macros = macros;
    }

    /** What the query reads per link; numbers are null when the client does not share them. */
    private record Facts(UUID linkId, String email, boolean paused, LocalDate joined, LocalDate since, boolean viewTraining,
                         boolean viewNutrition, boolean viewBody, Double weight, Double previousWeight,
                         int weightDays, Double goalWeight, Integer steps, int stepDays, Integer stepGoal,
                         int workouts, int freeWorkouts, int foodDays, LocalDate lastActivity, String checkin, boolean checkinDue, int missedCheckins,
                         LocalDate lastCheckinWeek,
                         String phone, Instant contactedAt) {
    }

    /** {@code start} is moved to its Monday; null means the last full week. */
    @Transactional
    public Week week(String coachEmail, LocalDate start) {
        LocalDate today = AppClock.today();
        LocalDate monday = (start == null ? today.minusWeeks(1) : start).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        if (monday.isAfter(today)) monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate sunday = monday.plusDays(6);
        LocalDate lastDay = sunday.isBefore(today) ? sunday : today.minusDays(1);
        int days = (int) Math.max(0, ChronoUnit.DAYS.between(monday, lastDay) + 1);
        UUID coachId = coachId(coachEmail);
        LocalDate from = monday;
        List<Facts> facts = facts(coachId, monday, lastDay);
        recordAccess(coachId, facts);
        Batch batch = batch(facts, monday, lastDay, days);
        List<Row> rows = facts.stream()
                .map(f -> row(f, batch, from, lastDay, days, today))
                .sorted(Comparator.comparing((Row r) -> r.level().ordinal()).reversed()
                        .thenComparing(r -> r.signals().stream().anyMatch(s -> s.reason() == Reason.NOT_LOGGING) ? 0 : 1)
                        .thenComparing(r -> -r.signals().size())
                        .thenComparing(Row::linkId))
                .toList();
        return new Week(monday, days, rows);
    }

    /** The review shows each client's own figures, so it appears in what the client sees as consulted. */
    private void recordAccess(UUID coachId, List<Facts> facts) {
        List<Object[]> rows = new ArrayList<>();
        // Always in the same order: two pages asking at once would otherwise lock each other's rows.
        for (Facts f : facts.stream().sorted(Comparator.comparing(Facts::linkId)).toList()) {
            if (f.viewTraining()) rows.add(new Object[]{CoachAccessPolicy.Action.VIEW_WORKOUTS.name(), f.linkId(), coachId});
            if (f.viewNutrition()) rows.add(new Object[]{CoachAccessPolicy.Action.VIEW_NUTRITION.name(), f.linkId(), coachId});
            if (f.viewBody()) {
                rows.add(new Object[]{CoachAccessPolicy.Action.VIEW_WEIGHT.name(), f.linkId(), coachId});
                rows.add(new Object[]{CoachAccessPolicy.Action.VIEW_STEPS.name(), f.linkId(), coachId});
            }
        }
        jdbc.batchUpdate("""
                INSERT INTO coach_access_log (coach_user_id, client_user_id, action, access_date)
                SELECT coach_user_id, client_user_id, ?, CURRENT_DATE FROM coach_clients WHERE id = ? AND coach_user_id = ?
                ON CONFLICT (client_user_id, coach_user_id, action, access_date)
                DO UPDATE SET hits = coach_access_log.hits + 1, last_at = NOW()
                """, rows);
    }

    private List<Facts> facts(UUID coachId, LocalDate monday, LocalDate lastDay) {
        Instant now = Instant.now();
        return jdbc.query("""
                SELECT cc.id, u.email, cc.followup_paused, (cc.created_at AT TIME ZONE cc.review_zone)::date AS joined,
                       (GREATEST(cc.created_at, cc.setup_started_at, cc.followup_started_at) AT TIME ZONE cc.review_zone)::date AS since,
                       cc.can_view_training AND COALESCE(cc.coaching_setup #>> '{services,training}', 'true') <> 'false' AS view_training,
                       cc.can_view_nutrition AND COALESCE(cc.coaching_setup #>> '{services,nutrition}', 'false') = 'true' AS view_nutrition,
                       cc.can_view_body AS view_body,
                       CASE WHEN cc.can_view_body THEN (SELECT AVG(w.weight) FROM weight_entries w
                           WHERE w.user_email = u.email AND w.date BETWEEN ?::date AND ?::date) END AS weight,
                       CASE WHEN cc.can_view_body THEN (SELECT AVG(w.weight) FROM weight_entries w
                           WHERE w.user_email = u.email AND w.date BETWEEN ?::date - 7 AND ?::date - 1) END AS previous_weight,
                       CASE WHEN cc.can_view_body THEN (SELECT COUNT(*) FROM weight_entries w
                           WHERE w.user_email = u.email AND w.date BETWEEN ?::date AND ?::date) ELSE 0 END AS weight_days,
                       CASE WHEN cc.can_view_body THEN COALESCE(CAST(cc.coaching_setup ->> 'goalWeight' AS double precision),
                           (SELECT s.goal_weight FROM user_settings s WHERE s.user_email = u.email
                              AND s.weekly_goal <> 0 AND s.goal_weight > 0)) END AS goal_weight,
                       CASE WHEN cc.can_view_body THEN (SELECT ROUND(AVG(s.steps))::integer FROM steps_entries s
                           WHERE s.user_email = u.email AND s.date BETWEEN ?::date AND ?::date) END AS steps,
                       CASE WHEN cc.can_view_body THEN (SELECT COUNT(*) FROM steps_entries s
                           WHERE s.user_email = u.email AND s.date BETWEEN ?::date AND ?::date) ELSE 0 END AS step_days,
                       CAST(cc.coaching_setup ->> 'stepGoal' AS integer) AS step_goal,
                       CASE WHEN cc.can_view_training THEN (SELECT ARRAY[COUNT(*), COUNT(*) FILTER (WHERE w.program_day_id IS NULL)] FROM workouts w, (SELECT extract(epoch FROM d.a::timestamp AT TIME ZONE cc.review_zone)::bigint AS lo, extract(epoch FROM (d.b + 1)::timestamp AT TIME ZONE cc.review_zone)::bigint AS hi FROM (SELECT ?::date AS a, ?::date AS b) d) r
                           WHERE w.user_email = u.email -- the client's days as epoch numbers, in ms or (old rows) in s, so the index serves it; a session belongs to the day it began
                           AND (COALESCE(w.finished_at, w.started_at) >= r.lo * 1000 AND COALESCE(w.finished_at, w.started_at) < (r.hi + 86400) * 1000
                                AND COALESCE(w.started_at, w.finished_at) >= r.lo * 1000 AND COALESCE(w.started_at, w.finished_at) < r.hi * 1000
                                OR COALESCE(w.finished_at, w.started_at) >= r.lo AND COALESCE(w.finished_at, w.started_at) < r.hi + 86400
                                AND COALESCE(w.started_at, w.finished_at) >= r.lo AND COALESCE(w.started_at, w.finished_at) < r.hi)) ELSE ARRAY[0, 0]::bigint[] END AS workouts,
                       CASE WHEN cc.can_view_nutrition THEN (SELECT COUNT(DISTINCT f.log_date) FROM food_logs f
                           WHERE f.user_email = u.email AND f.log_date BETWEEN ?::date AND ?::date) ELSE 0 END AS food_days,
                       GREATEST(
                           CASE WHEN cc.can_view_training THEN (to_timestamp(GREATEST((SELECT MAX(COALESCE(w.finished_at, w.started_at)) / 1000 FROM workouts w
                                WHERE w.user_email = u.email AND COALESCE(w.finished_at, w.started_at) > 100000000000), (SELECT MAX(COALESCE(w.finished_at, w.started_at))
                                FROM workouts w WHERE w.user_email = u.email AND COALESCE(w.finished_at, w.started_at) <= 100000000000))) AT TIME ZONE cc.review_zone)::date END,
                           CASE WHEN cc.can_view_nutrition THEN (SELECT MAX(f.log_date) FROM food_logs f WHERE f.user_email = u.email) END,
                           CASE WHEN cc.can_view_body THEN (SELECT MAX(w.date) FROM weight_entries w WHERE w.user_email = u.email) END,
                           (SELECT (MAX(c.updated_at) AT TIME ZONE cc.review_zone)::date FROM checkins c WHERE c.link_id = cc.id)
                       ) AS last_activity,
                       (SELECT CASE WHEN c.coach_reply IS NOT NULL AND (c.replied_at IS NULL OR c.updated_at <= c.replied_at)
                                    THEN 'REPLIED' ELSE 'SENT' END
                          FROM checkins c WHERE c.link_id = cc.id AND c.week_start = ?::date) AS checkin,
                       COALESCE(cc.coaching_setup ->> 'reviewed', 'false') = 'true' AS checkin_due,
                       (SELECT MAX(c.week_start) FROM checkins c WHERE c.link_id = cc.id) AS last_checkin_week, %s,
                       cc.contact_phone, cc.contacted_at
                FROM coach_clients cc JOIN users u ON u.id = cc.client_user_id
                WHERE cc.coach_user_id = ? AND cc.status = 'ACTIVE'
                """.formatted(CoachScheduleService.COLUMNS), (rs, n) -> new Facts(rs.getObject("id", UUID.class), rs.getString("email"),
                        rs.getBoolean("followup_paused"), rs.getObject("joined", LocalDate.class), rs.getObject("since", LocalDate.class),
                        rs.getBoolean("view_training"), rs.getBoolean("view_nutrition"), rs.getBoolean("view_body"),
                        rs.getObject("weight", Double.class), rs.getObject("previous_weight", Double.class),
                        rs.getInt("weight_days"), rs.getObject("goal_weight", Double.class),
                        rs.getObject("steps", Integer.class), rs.getInt("step_days"),
                        rs.getObject("step_goal", Integer.class), counts(rs)[0].intValue(), counts(rs)[1].intValue(), rs.getInt("food_days"),
                        rs.getObject("last_activity", LocalDate.class), rs.getString("checkin"),
                        rs.getBoolean("checkin_due"),
                        CoachScheduleService.missing(CoachScheduleService.read(rs, now),
                                rs.getObject("last_checkin_week", LocalDate.class), now),
                        rs.getObject("last_checkin_week", LocalDate.class), rs.getString("contact_phone"), instant(rs.getTimestamp("contacted_at"))),
                monday, lastDay, monday, monday, monday, lastDay, monday, lastDay, monday, lastDay,
                monday, lastDay, monday, lastDay, monday, coachId);
    }

    /** The week's workouts, and how many of them were not a session of the plan. */
    private static Long[] counts(java.sql.ResultSet rs) throws java.sql.SQLException {
        return (Long[]) rs.getArray("workouts").getArray();
    }

    /**
     * What the rows need beyond {@link Facts}, read for all the clients at once so the number of queries does not
     * grow with them: the days each program prescribes a session, the food of each day and the coach's targets.
     */
    private record Batch(Map<String, Set<LocalDate>> trainingDays, Map<String, List<double[]>> food,
                         Map<String, Map<LocalDate, MacrosDTO>> targets) {
    }

    private Batch batch(List<Facts> facts, LocalDate monday, LocalDate lastDay, int days) {
        if (days == 0) return new Batch(Map.of(), Map.of(), Map.of());
        List<String> eaters = facts.stream().filter(f -> f.viewNutrition() && f.foodDays() > 0).map(Facts::email).toList();
        // The targets of a day depend on whether it is a training day, whatever the client shares with this coach.
        List<String> programmed = facts.stream().filter(f -> f.viewTraining() || eaters.contains(f.email()))
                .map(Facts::email).toList();
        Map<String, Set<LocalDate>> trainingDays = programmed.isEmpty() ? Map.of()
                : programs.trainingDays(programmed, monday, lastDay);
        if (eaters.isEmpty()) return new Batch(trainingDays, Map.of(), Map.of());
        // A day with a workout logged is fed as a training day too, but it was not a planned session.
        Map<String, Set<LocalDate>> fuelDays = programs.fuelDays(trainingDays, eaters, monday, lastDay);
        Map<String, List<double[]>> food = new HashMap<>();
        jdbc.query("""
                SELECT user_email, log_date, SUM(kcal), SUM(protein) FROM food_logs
                WHERE user_email IN (%s) AND log_date BETWEEN ? AND ? GROUP BY user_email, log_date
                """.formatted(String.join(",", Collections.nCopies(eaters.size(), "?"))),
                rs -> {
                    food.computeIfAbsent(rs.getString(1), k -> new ArrayList<>()).add(new double[]{
                            rs.getObject(2, LocalDate.class).toEpochDay(), rs.getDouble(3), rs.getDouble(4)});
                }, Stream.concat(eaters.stream(), Stream.of(monday, lastDay)).toArray());
        return new Batch(trainingDays, food, macros.coachTargets(eaters, monday, lastDay, fuelDays));
    }

    private Row row(Facts f, Batch batch, LocalDate monday, LocalDate lastDay, int days, LocalDate today) {
        // Linked on the week's Monday or later: it is their first week, so it is not judged yet.
        boolean starting = !f.joined().isBefore(monday);
        // Changing the follow-up's day or resuming it starts its count again: none is owed for a week before that.
        boolean owed = f.since() == null || f.since().isBefore(monday);
        boolean latest = monday.equals(today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(1));
        List<Signal> signals = new ArrayList<>();

        Weight weight = null;
        if (f.viewBody()) {
            Double change = f.weight() == null || f.previousWeight() == null ? null : round(f.weight() - f.previousWeight(), 1);
            Double percent = change == null ? null : round((f.weight() - f.previousWeight()) / f.previousWeight() * 100, 2);
            weight = new Weight(round(f.weight(), 1), round(f.previousWeight(), 1), change, percent, f.weightDays());
            // Half a week of weigh-ins against a full one is noise: the weight is judged once the week is over.
            if (days == 7) weightSignal(f, percent).ifPresent(signals::add);
        }

        Steps steps = null;
        if (f.viewBody() && (f.stepGoal() != null || f.stepDays() > 0)) {
            steps = new Steps(f.steps(), f.stepGoal(), f.stepDays());
            if (f.stepGoal() != null && f.steps() != null && f.stepGoal() > 0) {
                int percent = (int) Math.round(100.0 * f.steps() / f.stepGoal());
                if (percent < 70) signals.add(new Signal(Reason.FEW_STEPS, Level.RED, percent));
                else if (percent < 90) signals.add(new Signal(Reason.FEW_STEPS, Level.AMBER, percent));
            }
        }

        Training training = null;
        if (f.viewTraining()) {
            int planned = days == 0 ? 0 : batch.trainingDays().getOrDefault(f.email(), Set.of()).size();
            if (planned > 0 || f.workouts() > 0) {
                training = new Training(f.workouts(), planned, f.freeWorkouts());
                if (planned > 0 && f.workouts() == 0) signals.add(new Signal(Reason.FEW_WORKOUTS, Level.RED, planned));
                else if (planned > 0 && f.workouts() < planned - 1)
                    signals.add(new Signal(Reason.FEW_WORKOUTS, Level.AMBER, planned - f.workouts()));
            }
        }

        Food food = null;
        if (f.viewNutrition()) {
            food = food(f, batch);
            if (days >= 3) {
                double share = (double) f.foodDays() / days;
                int missing = days - f.foodDays();
                if (share < 0.4) signals.add(new Signal(Reason.FEW_FOOD_DAYS, Level.RED, missing));
                else if (share < 0.7) signals.add(new Signal(Reason.FEW_FOOD_DAYS, Level.AMBER, missing));
            }
            if (food.kcal() != null && food.kcalTarget() != null && food.kcalTarget() > 0) {
                int off = (int) Math.round(100.0 * (food.kcal() - food.kcalTarget()) / food.kcalTarget());
                // One or two days under the plan are too few to call the week red.
                if (Math.abs(off) > 25 && food.planDays() >= 3) signals.add(new Signal(Reason.KCAL_OFF, Level.RED, off));
                else if (Math.abs(off) > 25) signals.add(new Signal(Reason.KCAL_OFF, Level.AMBER, off));
                else if (Math.abs(off) > 10) signals.add(new Signal(Reason.KCAL_OFF, Level.AMBER, off));
            }
        }

        LocalDate reference = f.lastActivity() == null || (f.since() != null && f.lastActivity().isBefore(f.since()))
                ? f.since() : f.lastActivity();
        if (reference != null) {
            int idle = (int) Math.max(0, ChronoUnit.DAYS.between(reference, latest || !today.isAfter(lastDay) ? today : lastDay.plusDays(1)));
            if (idle >= 7) signals.add(new Signal(Reason.NOT_LOGGING, Level.RED, idle));
            else if (idle >= 3) signals.add(new Signal(Reason.NOT_LOGGING, Level.AMBER, idle));
        }

        String checkin = f.checkin();
        if (checkin == null && f.checkinDue() && !f.paused() && !starting && owed && days == 7) {
            checkin = "MISSING";
            // Another one sent since then settles it: there is nothing left to ask for.
            boolean settled = latest && f.lastCheckinWeek() != null && f.lastCheckinWeek().isAfter(monday);
            if (!settled) signals.add(new Signal(Reason.CHECKIN_MISSING, Level.AMBER, latest ? Math.max(1, f.missedCheckins()) : 1));
        }

        // Worst first; at the same level, someone who stopped logging comes before any figure.
        signals.sort(Comparator.comparing((Signal s) -> s.level().ordinal()).reversed()
                .thenComparing(s -> s.reason() == Reason.NOT_LOGGING ? 0 : 1));
        // A quiet week is only in order when there is something to look at.
        boolean unknown = signals.isEmpty() && f.weight() == null && f.stepDays() == 0
                && f.workouts() == 0 && training == null && f.foodDays() == 0;
        Level level = f.paused() || starting || unknown ? Level.GREY
                : signals.stream().map(Signal::level).max(Comparator.naturalOrder()).orElse(Level.GREEN);
        return new Row(f.linkId(), level, f.paused() || starting ? List.of() : signals, f.paused(), starting,
                f.lastActivity(), weight, steps, training, food, checkin, f.phone(), f.contactedAt());
    }

    /** Moving clearly away from the goal is red; a little away or too fast is amber; one flat week is only told, not flagged. Without a goal over 1 kg away there is nothing to judge. */
    private static java.util.Optional<Signal> weightSignal(Facts f, Double percent) {
        if (percent == null || f.goalWeight() == null || Math.abs(f.goalWeight() - f.weight()) <= NEAR_GOAL_KG) {
            return java.util.Optional.empty();
        }
        double towards = percent * Math.signum(f.goalWeight() - f.weight());
        int shown = (int) Math.round(percent * 10);
        if (towards < -SLOW_PERCENT) return java.util.Optional.of(new Signal(Reason.WEIGHT_UP,
                towards < -AWAY_PERCENT ? Level.RED : Level.AMBER, shown));
        if (towards < SLOW_PERCENT) return java.util.Optional.of(new Signal(Reason.WEIGHT_FLAT, Level.GREEN, shown));
        if (towards > FAST_PERCENT) return java.util.Optional.of(new Signal(Reason.WEIGHT_TOO_FAST, Level.AMBER, shown));
        return java.util.Optional.empty();
    }

    /** Averages of the days with food logged, against the plan in force each of those days. */
    private Food food(Facts f, Batch batch) {
        List<double[]> logged = batch.food().getOrDefault(f.email(), List.of());
        if (f.foodDays() == 0 || logged.isEmpty()) return new Food(0, null, null, null, null, 0);
        Map<LocalDate, MacrosDTO> goals = batch.targets().getOrDefault(f.email(), Map.of());
        // Only the days under the coach's own plan are judged: the client's own targets before it are not the coach's.
        double kcal = 0, protein = 0, planKcal = 0, planProtein = 0, kcalTarget = 0, proteinTarget = 0;
        int targets = 0;
        for (double[] day : logged) {
            kcal += day[1];
            protein += day[2];
            MacrosDTO goal = goals.get(LocalDate.ofEpochDay((long) day[0]));
            if (goal != null && goal.getKcal() != null && goal.getCoachName() != null) {
                planKcal += day[1];
                planProtein += day[2];
                kcalTarget += goal.getKcal();
                proteinTarget += goal.getProtein() == null ? 0 : goal.getProtein();
                targets++;
            }
        }
        int n = logged.size();
        if (targets == 0) return new Food(n, (int) Math.round(kcal / n), null, (int) Math.round(protein / n), null, 0);
        return new Food(n, (int) Math.round(planKcal / targets), (int) Math.round(kcalTarget / targets),
                (int) Math.round(planProtein / targets), (int) Math.round(proteinTarget / targets), targets);
    }

    /** The client's phone, kept by the coach to open WhatsApp from the review; blank removes it. */
    @Transactional
    public void setPhone(String coachEmail, UUID linkId, String phone) {
        String digits = phone == null ? "" : phone.replaceAll("[^0-9+]", "");
        boolean typed = phone != null && !phone.isBlank();
        if (typed && !digits.matches("[+]?[0-9]{6,15}")) {
            throw new com.ascension.exception.InvalidInputException("Escribe el teléfono con su prefijo, por ejemplo +34 600 000 000.");
        }
        update(coachEmail, linkId, "contact_phone = ?", typed ? digits : null);
    }

    /** Notes that the coach wrote to the client, so the review shows «escrito el día X». */
    @Transactional
    public Instant markContacted(String coachEmail, UUID linkId) {
        Instant now = Instant.now();
        update(coachEmail, linkId, "contacted_at = ?", Timestamp.from(now));
        return now;
    }

    private void update(String coachEmail, UUID linkId, String assignment, Object value) {
        int updated = jdbc.update("UPDATE coach_clients SET " + assignment
                + " WHERE id = ? AND coach_user_id = ? AND status = 'ACTIVE'", value, linkId, coachId(coachEmail));
        if (updated == 0) throw new com.ascension.exception.EntityNotFoundException("Atleta no encontrado");
    }

    private UUID coachId(String coachEmail) {
        List<UUID> ids = jdbc.queryForList("""
                SELECT cp.user_id FROM coach_profiles cp JOIN users u ON u.id = cp.user_id WHERE u.email = ?
                """, UUID.class, Emails.normalize(coachEmail));
        if (ids.isEmpty()) throw new SecurityException("User is not a coach");
        return ids.getFirst();
    }

    private static Double round(Double value, int decimals) {
        if (value == null) return null;
        double factor = Math.pow(10, decimals);
        return Math.round(value * factor) / factor;
    }

    private static Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}
