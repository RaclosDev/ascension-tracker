package com.ascension.service;

import com.ascension.TestcontainersConfiguration;
import com.ascension.dto.CoachWeekDtos.*;
import com.ascension.dto.PrescriptionDtos.Load;
import com.ascension.dto.PrescriptionDtos.Prescription;
import com.ascension.dto.ProgramDtos.*;
import com.ascension.exception.EntityNotFoundException;
import com.ascension.exception.InvalidInputException;
import com.ascension.service.CoachAccessPolicy.Action;
import com.ascension.service.CoachAccessPolicy.ClientAccess;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Chains of everything that changes what an athlete trains on a day. After each step: the coach's planning says
 * what the athlete has, no week but the one acted on has moved, and what was trained is still there.
 */
@SpringBootTest
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class CoachWeekChainsIntegrationTest {
    private static final int WEEKS = 5;

    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired CoachWeekService weeks;
    @Autowired ProgramAssignmentService assignments;
    @Autowired ProgramService programs;
    @Autowired ClientProgramService athletes;
    @Autowired CoachAccessPolicy access;
    @Autowired WeekAutoRepeat autoRepeat;
    @Autowired CoachService coaches;

    private final LocalDate today = LocalDate.now();
    private final LocalDate monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));

    @Test
    void publishingTheWeekATemplateStartsInMidweekKeepsTheRestOfTheTemplate() {
        Case c = new Case();
        c.assign(c.template("T", 3), week(1).plusDays(2), false);
        c.publish(1, "Mano");
        c.has(1, "Mano", 0).has(2, "T2").has(3, "T3");
    }

    @Test
    void takingBackAWeekGivesTheTemplateBackWhateverWasPublishedAroundIt() {
        Case c = new Case();
        c.assign(c.template("T", 4), week(1), false);
        c.publish(1, "Uno").publish(2, "Dos").publish(3, "Tres").publish(3, "Tres bis");
        c.withdraw(3).has(1, "Uno").has(2, "Dos").has(3, "T3").has(4, "T4");
        c.withdraw(1).has(1, "T1").has(2, "Dos").has(3, "T3").has(4, "T4");
        c.withdraw(2).has(1, "T1").has(2, "T2").has(3, "T3").has(4, "T4");
    }

    @Test
    void takingBackAWeekDoesNotBringBackTheTemplateWeeksCancelledAfterIt() {
        Case c = new Case();
        c.assign(c.template("T", 4), week(1), false);
        c.publish(2, "Mano");
        c.end(c.current(week(3)));
        c.has(1, "T1").has(2, "Mano").has(3, "").has(4, "");
        c.withdraw(2).has(1, "T1").has(2, "T2").has(3, "").has(4, "");
    }

    @Test
    void aTemplateFromMidweekOverAPublishedWeekLeavesNoWeekSayingWhatTheAthleteDoesNotHave() {
        for (boolean clear : List.of(true, false)) {
            Case c = new Case();
            c.publish(1, "Mano").publish(3, "Otra");
            c.assign(c.template("T", 2), week(1).plusDays(2), clear);
            // The first days stay as they were; the week written by hand is no longer what the athlete has.
            assertThat(name(c.athlete(week(1)))).isEqualTo("Mano");
            assertThat(name(c.athlete(week(1).plusDays(3)))).isEqualTo("T1");
            assertThat(c.row(1).publishedVersion()).isNull();
            c.has(2, "T2").has(3, "Otra").check("encima de una publicada");
        }
    }

    @Test
    void nextWeekIsNotRepeatedOverATemplateNorFromWhatWasNeverPublished() {
        Case given = new Case();
        given.publish(1, "Mano");
        given.assign(given.template("T", 2), week(2), false);
        Case draft = new Case();
        draft.save(1, "Borrador");
        Case edited = new Case();
        edited.publish(1, "Mano").save(1, "Sin publicar");
        List.of(given, draft, edited).forEach(Case::repeatsWeeks);

        autoRepeat.repeatFor(week(2));
        given.has(2, "T1").has(3, "T2");
        draft.has(2, "");
        edited.has(1, "Mano").has(2, "Mano");
    }

    @Test
    void repeatingOntoAWeekChangedSinceItWasSeenIsRefused() {
        Case c = new Case();
        c.save(1, "Uno").save(2, "Dos").save(2, "De otra pestaña");
        assertThatThrownBy(() -> weeks.repeat(c.coach, c.link, new Repeat(week(1), List.of(week(3), week(2)), Map.of(week(2), 1, week(3), 0))))
                .isInstanceOf(OptimisticLockingFailureException.class);
        assertThat(name(c.row(2).content().program().days().getFirst())).isEqualTo("De otra pestaña");
        assertThat(c.row(3).version()).isZero();
        weeks.repeat(c.coach, c.link, new Repeat(week(1), List.of(week(2)), Map.of(week(2), 2)));
        assertThat(name(c.row(2).content().program().days().getFirst())).isEqualTo("Uno");
    }

    @Test
    void aOneWeekTemplateIsStillToldFromAWeekWrittenByHandOnceItsOriginalIsDeleted() {
        Case c = new Case();
        UUID library = c.template("T", 1);
        c.assign(library, week(2), false);
        c.publish(1, "Mano");
        programs.deleteLibraryProgram(c.coach, library);
        c.has(2, "T1");
        assertThat(c.list()).extracting(Assignment::sourceProgramId, Assignment::ownWeek, Assignment::startDate)
                .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple(null, false, week(2)),
                        org.assertj.core.groups.Tuple.tuple(null, true, week(1)));
        c.check("borrar la plantilla");
    }

    @Test
    void endingTheRelationshipTakesWhatIsLeftAndKeepsWhatWasTrained() {
        Case c = new Case();
        c.assign(c.template("T", 4), today, false);
        c.publish(1, "Uno").train();
        c.publish(0, "Hoy").publish(2, "Dos");
        coaches.endLinkAsCoach(c.coach, c.link);
        for (int w = 0; w < WEEKS; w++) c.has(w, "");
        assertThat(c.linkedWorkouts()).isEqualTo(1);
        assertThatThrownBy(() -> weeks.publish(c.coach, c.link, week(2), new Publish(1)))
                .isInstanceOf(EntityNotFoundException.class);
    }

    @Test
    void aSessionUnderWayOrNotSentYetCountsWhateverChangedMeanwhile() {
        List<java.util.function.Consumer<Case>> meanwhile = List.of(c -> c.publish(0, "Otra"), c -> c.withdraw(0),
                c -> c.assign(c.template("T", 2), today, true), c -> coaches.endLinkAsCoach(c.coach, c.link));
        for (int i = 0; i < meanwhile.size(); i++) {
            Case c = new Case();
            c.publish(0, "Hoy");
            UUID day = c.todaysDay();
            meanwhile.get(i).accept(c);
            assertThat(athletes.ownsProgramDay(c.client, day)).isTrue();
            c.train(day);
            assertThat(c.linkedWorkouts()).isEqualTo(1);
            if (i != 3) c.check("entrenar lo de antes");
        }
    }

    @Test
    void whatOneCoachDoesLeavesTheWeeksOfAnotherAsTheyWere() {
        Case one = new Case();
        Case other = new Case(one.client);
        one.publish(1, "Uno");
        other.assign(other.template("T", 3), week(1), false);
        other.publish(2, "Dos").withdraw(2);
        assertThat(one.names(week(1))).containsExactlyInAnyOrder("Uno", "T1");
        coaches.endLinkAsCoach(other.coach, other.link);
        assertThat(one.names(week(1))).containsExactly("Uno");
        assertThat(one.row(1).publishedVersion()).isEqualTo(1);
        assertThatThrownBy(() -> weeks.get(other.coach, one.link, week(1))).isInstanceOf(EntityNotFoundException.class);
    }

    @Test
    void twoRequestsAtOnceNeitherLoseAnEditNorGiveTheWeekTwice() {
        Case c = new Case();
        c.save(1, "Uno");
        List<Boolean> saved = together(() -> c.save(1, days("A", 1), 1, "", "BUILD"), () -> c.save(1, days("B", 1), 1, "", "BUILD"));
        assertThat(saved).containsExactlyInAnyOrder(true, false);
        assertThat(c.row(1).version()).isEqualTo(2);
        Runnable publish = () -> weeks.publish(c.coach, c.link, week(1), new Publish(2));
        assertThat(together(publish, publish)).containsExactly(true, true);
        assertThat(c.list()).hasSize(1);
    }

    /** Whether each went through; the other way out is being told that somebody else changed it. */
    private static List<Boolean> together(Runnable... requests) {
        return java.util.Arrays.stream(requests).map(request -> java.util.concurrent.CompletableFuture.supplyAsync(() -> {
            try {
                request.run();
                return true;
            } catch (OptimisticLockingFailureException e) {
                return false;
            }
        })).toList().stream().map(java.util.concurrent.CompletableFuture::join).toList();
    }

    /** What follows a week keeps following it, with its own notes, and a note alone moves nobody. */
    @Test
    void theWeeksThatRepeatAnotherKeepTheirNotesAndMoveOnlyWithItsSessions() {
        Case c = new Case();
        c.save(1, "Uno").save(2, List.of(), 0, "nota", "DELOAD");
        weeks.repeat(c.coach, c.link, new Repeat(week(1), List.of(week(2), week(3)), null));
        c.publish(2);
        int before = c.row(2).version();
        c.save(1, c.row(1).content().program().days(), 1, "solo yo", "BUILD");
        assertThat(c.row(2).version()).isEqualTo(before);
        c.save(1, "Dos").has(2, "Uno").has(3, "");
        assertThat(c.row(2).content().privateNotes()).isEqualTo("nota");
        assertThat(c.row(2).content().intent()).isEqualTo("DELOAD");
        assertThat(name(c.row(3).content().program().days().getFirst())).isEqualTo("Dos");
        // Edited by hand it goes on by itself.
        c.save(3, "Propia").save(1, "Tres");
        assertThat(name(c.row(3).content().program().days().getFirst())).isEqualTo("Propia");
        assertThat(name(c.row(2).content().program().days().getFirst())).isEqualTo("Tres");
        c.check("editar la que se repite");
    }

    @ParameterizedTest
    @ValueSource(longs = {1, 2, 3, 4, 5, 6})
    void whateverTheOrderTheCoachReadsWhatTheAthleteHasAndNoOtherWeekMoves(long seed) {
        new Case().run(new Random(seed), 16);
    }

    private LocalDate week(int n) {
        return monday.plusWeeks(n);
    }

    private static String name(Day day) {
        return day == null ? "" : day.name();
    }

    /** One coach with one athlete. */
    private final class Case {
        final String coach = user();
        final String client;
        final UUID link;
        /** What each week had when it was last published by hand, and what it was published over. */
        final Map<Integer, Map<Integer, Day>> given = new HashMap<>();
        final Map<Integer, List<String>> under = new HashMap<>();
        final StringBuilder log = new StringBuilder();
        /** What was read since the last step: a chain looks at the same days before and after each one. */
        final Map<LocalDate, java.util.Optional<Day>> read = new HashMap<>();
        final Map<UUID, Program> plans = new HashMap<>();
        boolean chained;
        int trained;

        Case() {
            this(user());
        }

        Case(String client) {
            this.client = client;
            jdbc.update("INSERT INTO coach_profiles (user_id) SELECT id FROM users WHERE email = ?", coach);
            link = jdbc.queryForObject("""
                    INSERT INTO coach_clients (coach_user_id, client_user_id, status, can_view_training, can_view_nutrition, can_view_body, can_edit_training)
                    SELECT c.id, a.id, 'ACTIVE', true, false, false, true FROM users c, users a WHERE c.email = ? AND a.email = ? RETURNING id
                    """, UUID.class, coach, client);
            trainingMax(100);
        }

        void trainingMax(int kg) {
            jdbc.update("""
                    INSERT INTO coach_powerlifting_profiles (link_id, content, version) VALUES (?, CAST(? AS jsonb), 1)
                    ON CONFLICT (link_id) DO UPDATE SET content = EXCLUDED.content
                    """, link, "{\"enabled\":true,\"equipment\":\"CLASSIC\",\"federation\":\"\",\"trainingMax\":{\"squat\":" + kg
                    + ",\"bench\":100,\"deadlift\":100},\"marks\":[],\"notes\":\"\"}");
        }

        ClientAccess link() {
            return access.require(coach, link, Action.ASSIGN_PROGRAM);
        }

        Saved row(int week) {
            return weeks.get(coach, link, week(week));
        }

        List<Assignment> list() {
            return assignments.list(link());
        }

        UUID template(String name, int length) {
            List<Day> days = IntStream.rangeClosed(1, length).boxed()
                    .flatMap(w -> days(name + w, w).stream()).toList();
            return programs.createLibraryProgram(coach, new Program(null, name, null, length, days, null, "READY")).id();
        }

        Case save(int week, String name) {
            Saved row = row(week);
            return save(week, name == null ? List.of() : days(name, 1), row.version(), row.content().privateNotes(), row.content().intent());
        }

        Case save(int week, List<Day> days, int version, String note, String intent) {
            weeks.save(coach, link, week(week), new Save(new Content(new Program(null, "Semana", null, 1, days, null, "DRAFT"),
                    note, intent, ""), version));
            return this;
        }

        Case publish(int week, String name) {
            return save(week, name).publish(week);
        }

        Case publish(int week) {
            remember(week);
            published(weeks.publish(coach, link, week(week), new Publish(row(week).version())));
            return this;
        }

        void remember(int week) {
            if (row(week).publishedVersion() == null) under.put(week, view(week));
        }

        void published(Saved saved) {
            given.put((int) ChronoUnit.WEEKS.between(monday, saved.weekStart()), saved.content().program().days().stream()
                    .collect(Collectors.toMap(Day::dayIndex, day -> day)));
        }

        Case withdraw(int week) {
            UUID assignment = row(week).assignmentId();
            save(week, null);
            assignments.end(link(), assignment);
            read.clear();
            return this;
        }

        void assign(UUID library, LocalDate from, boolean clear) {
            assignments.assign(link(), new AssignRequest(library, from, null, clear));
        }

        void end(Assignment assignment) {
            assignments.end(link(), assignment.id());
        }

        /** The assignment that rules on a date. */
        Assignment current(LocalDate date) {
            UUID id = athletes.today(client, date).stream().filter(p -> p.day() != null).findFirst().orElseThrow().assignmentId();
            return list().stream().filter(a -> a.id().equals(id)).findFirst().orElseThrow();
        }

        void repeatsWeeks() {
            jdbc.update("UPDATE coach_clients SET coaching_setup = COALESCE(coaching_setup, '{}'::jsonb) || '{\"repeatWeeks\":true}'::jsonb WHERE id = ?", link);
        }

        List<String> names(LocalDate date) {
            return athletes.today(client, date).stream().filter(p -> p.day() != null).map(p -> p.day().name()).toList();
        }

        UUID todaysDay() {
            return athletes.today(client, today).stream().filter(p -> p.day() != null).findFirst().orElseThrow().day().id();
        }

        void train() {
            train(todaysDay());
        }

        void train(UUID day) {
            long now = System.currentTimeMillis();
            jdbc.update("""
                    INSERT INTO workouts (id, user_email, name, started_at, finished_at, program_day_id) VALUES (?, ?, 'Hecho', ?, ?, ?)
                    """, UUID.randomUUID().toString(), client, now - 1000, now, day);
            trained++;
        }

        int linkedWorkouts() {
            return jdbc.queryForObject("SELECT COUNT(*) FROM workouts w JOIN program_days d ON d.id = w.program_day_id WHERE w.user_email = ?",
                    Integer.class, client);
        }

        Day athlete(LocalDate date) {
            return chained ? read.computeIfAbsent(date, d -> java.util.Optional.ofNullable(readDay(d))).orElse(null) : readDay(date);
        }

        Day readDay(LocalDate date) {
            List<Day> found = athletes.today(client, date).stream().filter(p -> p.day() != null)
                    .map(p -> new Day(1, p.dayIndex(), p.day().name(), p.day().notes(), p.day().exercises())).toList();
            assertThat(found).as("un solo entreno el %s%n%s", date, log).hasSizeLessThanOrEqualTo(1);
            return found.isEmpty() ? null : found.getFirst();
        }

        /** The days looked at of a week: the ends, the middle and today, from today on. */
        List<LocalDate> dates(int week) {
            return java.util.stream.Stream.of(week(week), week(week).plusDays(3), week(week).plusDays(6), today).distinct().sorted()
                    .filter(date -> !date.isBefore(today) && !date.isBefore(week(week)) && date.isBefore(week(week + 1))).toList();
        }

        List<String> view(int week) {
            return dates(week).stream().map(date -> date + " " + text(athlete(date))).toList();
        }

        Case has(int week, String name) {
            return has(week, name, 6);
        }

        Case has(int week, String name, int lastDay) {
            for (LocalDate date : dates(week))
                if (lastDay == 6 || !date.isAfter(week(week).plusDays(lastDay)))
                    assertThat(name(athlete(date))).as("%s%n%s", date, log).isEqualTo(name);
            return this;
        }

        /** What Planificación shows for a week: its own content when published, or the program that covers it. */
        void check(String step) {
            List<Assignment> all = list().stream().filter(a -> !"ENDED".equals(a.status()) && !a.ownWeek()).toList();
            all.forEach(a -> plans.computeIfAbsent(a.id(), id -> assignments.plan(link(), id)));
            for (int w = 0; w < WEEKS; w++) {
                Saved row = row(w);
                for (LocalDate date : dates(w)) {
                    int index = date.getDayOfWeek().getValue();
                    Day shown = row.publishedVersion() == null ? program(all, date)
                            : row.publishedVersion() != row.version() ? given.get(w).get(index)
                            : row.content().program().days().stream().filter(d -> d.dayIndex() == index).findFirst().orElse(null);
                    assertThat(text(athlete(date))).as("%s: semana %d, %s%n%s", step, w, date, log).isEqualTo(text(shown));
                }
            }
            assertThat(linkedWorkouts()).as("entrenos%n%s", log).isEqualTo(trained);
            if (trained > 0) athletes.today(client, today).stream().filter(p -> p.day() != null)
                    .forEach(p -> assertThat(p.completedWorkoutId()).as("hecho hoy%n%s", log).isNotNull());
        }

        Day program(List<Assignment> all, LocalDate date) {
            for (Assignment a : all) {
                if (date.isBefore(a.startDate()) || (a.effectiveUntil() != null && !date.isBefore(a.effectiveUntil()))) continue;
                int week = (int) ChronoUnit.WEEKS.between(a.startDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)), date) + 1;
                for (Day day : plans.get(a.id()).days())
                    if (day.week() == week && day.dayIndex() == date.getDayOfWeek().getValue()) return day;
            }
            return null;
        }

        void run(Random random, int steps) {
            repeatsWeeks();
            chained = true;
            List<UUID> library = new ArrayList<>();
            for (int step = 0; step < steps; step++) {
                Map<Integer, List<String>> before = new TreeMap<>();
                for (int w = 0; w < WEEKS; w++) before.put(w, view(w));
                Set<Integer> mayMove = new HashSet<>();
                Set<Integer> byHand = IntStream.range(0, WEEKS).filter(w -> row(w).publishedVersion() != null).boxed().collect(Collectors.toSet());
                int w = random.nextInt(WEEKS);
                Saved row = row(w);
                boolean programMoved = false;
                String fresh = "H" + step;
                int action = random.nextInt(18);
                log.append(step).append(": ");
                try {
                    switch (action) {
                        case 0, 1 -> { log.append("guardar ").append(w); save(w, fresh); }
                        case 2 -> {
                            log.append("nota en ").append(w);
                            save(w, row.content().program().days(), row.version(), fresh, "DELOAD");
                        }
                        case 3, 4 -> { log.append("publicar ").append(w); mayMove.add(w); publish(w); }
                        case 5 -> { log.append("corregir y publicar ").append(w); mayMove.add(w); publish(w, fresh); }
                        case 6 -> {
                            List<WeekVersion> ready = IntStream.range(0, WEEKS).mapToObj(this::row)
                                    .filter(s -> s.version() > 0 && !s.content().program().days().isEmpty())
                                    .map(s -> new WeekVersion(s.weekStart(), s.version())).toList();
                            log.append("publicar todas ").append(ready.size());
                            if (ready.isEmpty()) continue;
                            for (WeekVersion r : ready) {
                                int n = (int) ChronoUnit.WEEKS.between(monday, r.week());
                                mayMove.add(n);
                                remember(n);
                            }
                            weeks.publishMany(coach, link, new PublishMany(ready)).forEach(this::published);
                        }
                        case 7 -> { log.append("vaciar ").append(w); save(w, null); }
                        case 8, 9 -> {
                            log.append("retirar ").append(w);
                            if (row.publishedVersion() == null) continue;
                            mayMove.add(w);
                            withdraw(w);
                            if (w > 0 && under.get(w) != null)
                                assertThat(view(w)).as("vuelve la plantilla%n%s", log).isEqualTo(under.get(w));
                        }
                        case 10 -> {
                            int source = random.nextInt(WEEKS);
                            log.append("repetir ").append(source).append(" en ").append(w);
                            if (source == w || row(source).content().program().days().isEmpty()) continue;
                            weeks.repeat(coach, link, new Repeat(week(source), List.of(week(w)), null));
                        }
                        case 11, 12 -> {
                            int length = 1 + random.nextInt(3);
                            LocalDate from = week(w).plusDays(random.nextInt(3) == 0 ? 2 : 0);
                            if (from.isBefore(today)) from = today;
                            log.append("asignar T").append(step).append(" de ").append(length).append(" desde ").append(from);
                            library.add(template("T" + step + "s", length));
                            boolean covering = IntStream.range(w, Math.min(WEEKS, w + length)).anyMatch(n -> row(n).version() > 0);
                            assign(library.getLast(), from, covering);
                            for (int n = w; n < w + length; n++) mayMove.add(n);
                            programMoved = true;
                        }
                        case 13 -> {
                            List<Assignment> open = list().stream().filter(a -> !"ENDED".equals(a.status()) && !a.ownWeek()).toList();
                            log.append("terminar ");
                            if (open.isEmpty()) continue;
                            Assignment a = open.get(random.nextInt(open.size()));
                            log.append(a.programName()).append(" ").append(a.startDate());
                            if (random.nextBoolean()) end(a); else athletes.end(client, a.id());
                            programMoved = true;
                        }
                        case 14 -> {
                            log.append("viernes");
                            if (view(1).stream().allMatch(s -> s.endsWith("libre"))) mayMove.add(1);
                            boolean open = row(1).version() == 0;
                            if (open) under.put(1, view(1));
                            autoRepeat.repeatFor(week(1));
                            if (open && row(1).publishedVersion() != null) published(row(1));
                        }
                        case 15 -> {
                            log.append("entrenar");
                            if (athlete(today) == null || trained > 0) continue;
                            train();
                        }
                        case 16 -> {
                            log.append("borrar plantilla y cambiar máximo");
                            if (!library.isEmpty()) programs.deleteLibraryProgram(coach, library.removeLast());
                            trainingMax(100 + step * 10);
                        }
                        default -> {
                            log.append("pestaña antigua ").append(w);
                            assertThatThrownBy(() -> save(w, days("Vieja", 1), row.version() + 1, "", "BUILD"))
                                    .isInstanceOf(OptimisticLockingFailureException.class);
                            jdbc.update("UPDATE coach_clients SET can_edit_training = false WHERE id = ?", link);
                            assertThatThrownBy(() -> save(w, days("Sin permiso", 1), row.version(), "", "BUILD")).isInstanceOf(RuntimeException.class);
                            jdbc.update("UPDATE coach_clients SET can_edit_training = true WHERE id = ?", link);
                        }
                    }
                } catch (InvalidInputException refused) {
                    log.append(" (rechazado)");
                    mayMove.clear();
                } finally {
                    log.append('\n');
                }
                read.clear();
                check("paso " + step);
                for (int n = 0; n < WEEKS; n++) {
                    if (mayMove.contains(n)) continue;
                    // A template given or ended moves the ones it takes the place of, never a week written by hand.
                    if (programMoved && !byHand.contains(n)) continue;
                    assertThat(view(n)).as("la semana %d no se ha tocado%n%s", n, log).isEqualTo(before.get(n));
                }
                if (programMoved) under.clear();
            }
        }
    }

    private static List<Day> days(String name, int week) {
        return IntStream.rangeClosed(1, 7).mapToObj(day -> new Day(week, day, name, null, List.of(
                exercise("bench-press", new Load("KG", BigDecimal.valueOf(40 + name.hashCode() % 7 + day), "TOTAL", null, null, null, null, null)),
                exercise("squat", new Load("PERCENT_TM", BigDecimal.valueOf(60 + day), "TOTAL", "squat", BigDecimal.valueOf(2.5), null, null, null))))).toList();
    }

    private static Exercise exercise(String id, Load load) {
        return new Exercise(id, id, null, null, 3, 5, 5, null, null, null, null, null, null, new Prescription(load, null));
    }

    /** Name and kilos, as the athlete reads them. */
    private static String text(Day day) {
        return day == null ? "libre" : day.name() + day.exercises().stream().map(e -> {
            Load load = e.prescription().load();
            BigDecimal kilos = "KG".equals(load.mode()) ? load.amount() : load.resolvedKg();
            return " " + (kilos == null ? "?" : kilos.stripTrailingZeros().toPlainString());
        }).collect(Collectors.joining());
    }

    private String user() {
        String email = UUID.randomUUID() + "@chains.test";
        users.ensureUserExists(email, "Chains Test", null);
        return email;
    }
}
