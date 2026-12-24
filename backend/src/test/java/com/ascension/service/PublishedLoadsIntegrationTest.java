package com.ascension.service;

import com.ascension.TestcontainersConfiguration;
import com.ascension.dto.CoachWeekDtos.*;
import com.ascension.dto.PowerliftingDtos;
import com.ascension.dto.PowerliftingDtos.Equipment;
import com.ascension.dto.PowerliftingDtos.Maxes;
import com.ascension.dto.PowerliftingDtos.Profile;
import com.ascension.dto.PrescriptionDtos.Load;
import com.ascension.dto.PrescriptionDtos.Prescription;
import com.ascension.dto.PrescriptionDtos.SetTarget;
import com.ascension.dto.ProgramDtos.*;
import com.ascension.exception.InvalidInputException;
import com.ascension.service.CoachAccessPolicy.Action;
import com.ascension.service.CoachAccessPolicy.ClientAccess;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.ThrowingConsumer;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.params.provider.Arguments.arguments;

/**
 * The kilos of a percentage through every order of changing the training max, recalculating and planning. One rule
 * holds after each step: the coach's planning and the athlete's app say the same kilos.
 */
@SpringBootTest
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class PublishedLoadsIntegrationTest {
    private static final int WEEKS = 4;

    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired CoachWeekService weeks;
    @Autowired PowerliftingService powerlifting;
    @Autowired ProgramAssignmentService assignments;
    @Autowired ProgramService programs;
    @Autowired ClientProgramService athletes;
    @Autowired CoachAccessPolicy access;

    private final LocalDate today = LocalDate.now();
    private final LocalDate monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));

    /** Every chain starts with a maximum of 100 kg and asks for 80 %: 80 kg; 95 with 120, 105 with 130. */
    static Stream<Arguments> chains() {
        return Stream.of(
                chain("cambiar el máximo no mueve lo publicado", c -> c.publish(1).max(120), "80 - -", 1),
                chain("aceptar recalcular", c -> c.publish(1).max(120).refresh(), "95 - -"),
                chain("aceptar dos veces, por una respuesta perdida", c -> c.publish(1).max(120).refresh().refresh(), "95 - -"),
                chain("varios cambios y recalcular al final", c -> c.publish(1).max(120).max(90).max(130).refresh(), "105 - -"),
                chain("rechazar, volver a cambiar y rechazar", c -> c.publish(1).max(120).publish(2).max(130), "80 95 -", 1, 2),
                chain("volver al máximo de antes", c -> c.publish(1).max(120).max(100), "80 - -"),
                chain("vaciarlo deja lo publicado", c -> c.publish(1).max(null).refresh(), "80 - -"),
                chain("vaciarlo y poner otro", c -> c.publish(1).max(null).max(120), "80 - -", 1),
                chain("primera vez", c -> c.max(null).refused(() -> c.publish(1)).max(120).publish(1), "95 - -"),
                chain("sin máximo no se vuelve a publicar", c -> c.publish(1).max(null).save(1, 85).refused(() -> c.publishSaved(1)), "80 - -"),
                chain("editar sin publicar tras el cambio", c -> c.publish(1).max(120).save(1, 85).refresh(), "80 - -"),
                chain("editar y publicar tras el cambio", c -> c.publish(1).max(120).save(1, 85).publishSaved(1), "102.5 - -"),
                chain("editar, deshacer y recalcular", c -> c.publish(1).max(120).save(1, 85).save(1, 80).refresh(), "95 - -"),
                chain("editar y deshacer sin recalcular", c -> c.publish(1).max(120).save(1, 85).save(1, 80), "80 - -", 1),
                chain("anotar algo privado tras el cambio", c -> c.publish(1).max(120).note(1), "80 - -", 1),
                chain("volver a publicar sin cambios", c -> c.publish(1).max(120).publishSaved(1), "80 - -", 1),
                chain("cambiar el tipo de semana y publicar", c -> c.publish(1).max(120).intent(1).publishSaved(1), "95 - -"),
                chain("repetir antes y publicar después", c -> c.publish(1).repeat(1, 2, 3).publishSaved(2).max(120).publishSaved(3), "80 80 95", 1, 2),
                chain("repetir después", c -> c.publish(1).max(120).repeat(1, 2).publishSaved(2), "80 95 -", 1),
                chain("repetir la anterior de una vez", c -> c.publish(1).max(120).repeatPrevious(2), "80 95 -", 1),
                chain("repetir encima de una publicada y recalcular", c -> c.publish(1).publish(2).max(120).repeat(1, 2).refresh(), "95 95 -"),
                chain("editar la que otras repiten", c -> c.publish(1).repeat(1, 2).publishSaved(2).max(120).save(1, 85).refresh(), "80 80 -"),
                chain("vaciar tras el cambio", c -> c.publish(1).max(120).empty(1).refresh(), "80 - -"),
                chain("publicar varias tras el cambio", c -> c.publish(1).save(1, 85).save(2, 80).save(3, 90).max(120).publishMany(1, 2, 3), "102.5 95 107.5"),
                chain("plantilla de varias semanas", c -> c.assign(3).max(120), "80 80 80", 1, 2, 3),
                chain("plantilla recalculada", c -> c.assign(3).max(120).refresh(), "95 95 95"),
                chain("plantilla dada tras el cambio", c -> c.max(120).assign(3), "95 95 95"),
                chain("corregir a mano una semana de la plantilla", c -> c.assign(3).max(120).publish(2), "80 95 80", 1, 3),
                chain("corregir, recalcular y volver a cambiar", c -> c.assign(3).publish(2).max(120).refresh().max(130), "95 95 95", 1, 2, 3),
                chain("adaptar la plantilla tras el cambio", c -> c.assign(3).max(120).adapt(), "95 95 95"),
                chain("retirar una semana trae la plantilla con los kilos de entonces y lo dice",
                        c -> c.assign(3).publish(2).max(120).refresh().withdraw(2), "95 80 95", 2),
                chain("borrar la plantilla de la biblioteca", c -> c.assign(3).deleteLibrary().max(120).refresh(), "95 95 95"));
    }

    private static Arguments chain(String name, ThrowingConsumer<Case> steps, String kilos, Integer... outdated) {
        return arguments(name, steps, kilos, List.of(outdated));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("chains")
    void theAthleteHasTheKilosTheCoachReads(String name, ThrowingConsumer<Case> steps, String kilos, List<Integer> outdated) throws Throwable {
        Case c = new Case(100);
        steps.accept(c);
        assertThat(String.join(" ", IntStream.rangeClosed(1, 3).mapToObj(w -> c.athlete(week(w))).toList())).isEqualTo(kilos);
        assertThat(c.outdatedWeeks()).isEqualTo(outdated);
        c.check(name);
    }

    @Test
    void whatIsTrainedTodayKeepsItsKilosAndWhatIsNotFollowsTheMaximum() {
        for (boolean template : List.of(false, true)) {
            Case trained = new Case(100);
            Case pending = new Case(100);
            for (Case c : List.of(trained, pending)) {
                if (template) c.assignFrom(monday, 2); else c.publish(0).publish(1);
                if (c == trained) c.train();
                c.max(120).refresh();
                assertThat(c.athlete(week(1))).isEqualTo("95");
                assertThat(c.outdatedWeeks()).isEmpty();
                c.check("recalcular la semana en curso");
            }
            assertThat(trained.athlete(today)).isEqualTo("80");
            assertThat(pending.athlete(today)).isEqualTo("95");
        }
    }

    @Test
    void oneTemplateGivesEachAthleteTheirOwnKilosAndOneMaximumMovesNobodyElse() {
        Case one = new Case(100);
        Case other = new Case(one.coach, 60);
        Case none = new Case(one.coach, null);
        UUID library = one.template(3);
        for (Case c : List.of(one, other)) c.assign(library, week(1));
        assertThatThrownBy(() -> none.assign(library, week(1))).isInstanceOf(InvalidInputException.class).hasMessageContaining("banca");
        assertThat(none.athlete(week(1))).isEqualTo("-");
        one.max(120).refresh();
        assertThat(one.athlete(week(1))).isEqualTo("95");
        assertThat(other.athlete(week(1))).isEqualTo("47.5");
        assertThat(other.outdatedWeeks()).isEmpty();
    }

    /** The same table as «kilos of a percentage» in the web's trainingMaxChange.test.tsx: both must round alike. */
    @ParameterizedTest
    @CsvSource({"100,82,2.5,82.5", "142.5,67.5,2.5,95", "101.25,50,0.5,50.5", "101,50,1,51", "97.5,72.25,0.5,70.5",
            "183.75,87.5,2.5,160", "100.1,70,1,70", "225,102.5,2.5,230", "42.5,12.5,2.5,5", "115,97.83,2.5,112.5"})
    void aPercentageIsRoundedToThePlates(BigDecimal max, BigDecimal percent, BigDecimal step, BigDecimal kilos) {
        Case c = new Case(max);
        c.save(1, List.of(day(1, 1, new Load("PERCENT_TM", percent, "TOTAL", "bench", step, null, null, null)))).publishSaved(1);
        assertThat(new BigDecimal(c.athlete(week(1)))).isEqualByComparingTo(kilos);
        c.check("redondeo");
    }

    @Test
    void eachSetOfAnExerciseFollowsItsOwnPercentageAndNothingElseMoves() {
        Case c = new Case(100);
        Load kg = new Load("KG", new BigDecimal("61.25"), "TOTAL", null, null, null, null, null);
        Load share = new Load("PERCENT_TOP", new BigDecimal("90"), "TOTAL", null, null, null, null, null);
        List<SetTarget> sets = List.of(set("WARMUP", percent(40)), set("TOP", percent(90)), set("BACKOFF", share), set("WORK", null), set("WORK", kg));
        Exercise bench = new Exercise("bench-press", "Press banca", null, null, 5, 5, 5, null, null, null, null, null, null,
                new Prescription(percent(70), sets));
        c.save(1, List.of(new Day(1, 1, "Banca", null, List.of(bench)))).publishSaved(1);
        assertThat(c.athlete(week(1))).isEqualTo("40/90/90%/70/61.25");
        c.max(120).check("cambiar el máximo");
        assertThat(c.refresh().athlete(week(1))).isEqualTo("47.5/107.5/90%/85/61.25");
        c.check("recalcular");
    }

    @Test
    void aMaximumChangedWhilePublishingGivesTheKilosOfOneOfThemAndTellsWhenTheyAreOld() {
        for (int i = 0; i < 3; i++) {
            Case c = new Case(100);
            c.save(1, 80);
            CompletableFuture.allOf(CompletableFuture.runAsync(() -> c.max(120)), CompletableFuture.runAsync(() -> c.publishSaved(1))).join();
            String kilos = c.athlete(week(1));
            assertThat(kilos).isIn("80", "95");
            assertThat(c.outdatedWeeks()).isEqualTo(kilos.equals("80") ? List.of(1) : List.of());
            CompletableFuture.allOf(CompletableFuture.runAsync(c::refresh), CompletableFuture.runAsync(c::refresh)).join();
            assertThat(c.athlete(week(1))).isEqualTo("95");
            c.check("a la vez");
        }
    }

    @ParameterizedTest
    @ValueSource(longs = {11, 12, 13, 14})
    void whateverTheOrderBothReadTheSameKilosAndRecalculatingLeavesNoneBehind(long seed) {
        Random random = new Random(seed);
        Case c = new Case(100);
        StringBuilder log = new StringBuilder();
        int max = 100;
        for (int step = 0; step < 14; step++) {
            int w = random.nextInt(WEEKS);
            int percent = 60 + 5 * random.nextInt(8);
            int action = random.nextInt(12);
            List<String> before = c.view();
            boolean moves = false;
            log.append('\n').append(step).append(" (").append(w).append("): ").append(action);
            try {
                switch (action) {
                    case 0, 1, 2 -> c.max(max = 80 + 10 * random.nextInt(8));
                    case 3 -> { moves = true; c.refresh(); }
                    case 4 -> c.save(w, percent);
                    case 5 -> c.note(w);
                    case 6, 7 -> { moves = true; c.save(w, percent).publishSaved(w); }
                    case 8 -> { if (c.row(w).version() > 0) c.repeat(w, (w + 1) % WEEKS); }
                    case 9 -> { moves = true; if (w > 0) c.assignFrom(week(w), 2); }
                    case 10 -> { moves = true; if (w > 0 && c.row(w).assignmentId() != null) c.withdraw(w); }
                    default -> { if (!"-".equals(c.athlete(today))) c.train(); }
                }
            } catch (InvalidInputException refused) {
                log.append(" rechazado");
            }
            c.check(log.toString());
            if (!moves) assertThat(c.view()).as(log.toString()).isEqualTo(before);
        }
        c.refresh().check(log + "\nal final");
        assertThat(c.outdatedWeeks()).as(log.toString()).isEmpty();
        for (int w = 1; w < WEEKS; w++) {
            Saved row = c.row(w);
            // Edits still to be published are the coach's to give: until then the athlete goes on as they were.
            if (row.publishedVersion() != null && row.publishedVersion() != row.version()) continue;
            for (Load load : c.loads(week(w)))
                assertThat(load.referenceKg()).as("semana %d%s", w, log).isEqualByComparingTo(BigDecimal.valueOf(max));
        }
    }

    private LocalDate week(int n) {
        return monday.plusWeeks(n);
    }

    private static Load percent(int amount) {
        return new Load("PERCENT_TM", BigDecimal.valueOf(amount), "TOTAL", "bench", new BigDecimal("2.5"), null, null, null);
    }

    private static SetTarget set(String kind, Load load) {
        return new SetTarget(kind, 5, null, null, load, null, null);
    }

    private static Day day(int week, int index, Load load) {
        return new Day(week, index, "Banca", null, List.of(new Exercise("bench-press", "Press banca", null, null, 3, 5, 5, null, null, null,
                null, null, null, new Prescription(load, null))));
    }

    private static String text(BigDecimal kilos) {
        return kilos == null ? "?" : kilos.stripTrailingZeros().toPlainString();
    }

    private static String text(Load load) {
        return load == null ? "libre" : switch (load.mode()) {
            case "KG" -> text(load.amount());
            case "PERCENT_TOP" -> text(load.amount()) + "%";
            default -> text(load.resolvedKg());
        };
    }

    /** The kilos of each set, as the web and the athlete's app read them. */
    private static String text(Day day) {
        if (day == null) return "-";
        Prescription p = day.exercises().getFirst().prescription();
        return p.sets() == null ? text(p.load())
                : String.join("/", p.sets().stream().map(set -> text(set.load() == null ? p.load() : set.load())).toList());
    }

    /** One coach with one athlete, whose weeks train the bench on Monday; the one under way, today. */
    final class Case {
        final String coach;
        final String client = user();
        final UUID link;
        private UUID library;

        Case(Number max) {
            this(user(), max);
        }

        Case(String coach, Number max) {
            this.coach = coach;
            jdbc.update("INSERT INTO coach_profiles (user_id) SELECT id FROM users WHERE email = ? ON CONFLICT DO NOTHING", coach);
            link = jdbc.queryForObject("""
                    INSERT INTO coach_clients (coach_user_id, client_user_id, status, can_view_training, can_view_nutrition, can_view_body, can_edit_training)
                    SELECT c.id, a.id, 'ACTIVE', true, false, false, true FROM users c, users a WHERE c.email = ? AND a.email = ? RETURNING id
                    """, UUID.class, coach, client);
            if (max != null) max(max);
        }

        ClientAccess link() {
            return access.require(coach, link, Action.ASSIGN_PROGRAM);
        }

        Case max(Number kg) {
            BigDecimal bench = kg == null ? null : new BigDecimal(kg.toString());
            powerlifting.save(coach, link, new PowerliftingDtos.SaveRequest(new Profile(true, Equipment.CLASSIC, "",
                    new Maxes(null, bench, null), List.of(), "", List.of()), powerlifting.get(coach, link).version()));
            return this;
        }

        Case refresh() {
            weeks.refreshLoads(coach, link);
            return this;
        }

        Saved row(int week) {
            return weeks.get(coach, link, week(week));
        }

        Case save(int week, int amount) {
            return save(week, List.of(day(1, week == 0 ? today.getDayOfWeek().getValue() : 1, percent(amount))));
        }

        Case save(int week, List<Day> days) {
            Saved row = row(week);
            return write(row, new Content(new Program(null, "Semana", null, 1, days, null, "DRAFT"), row.content().privateNotes(),
                    row.content().intent(), row.content().decision()));
        }

        /** What the web sends back holds the kilos it was shown, as this does. */
        private Case write(Saved row, Content content) {
            weeks.save(coach, link, row.weekStart(), new Save(content, row.version()));
            return this;
        }

        Case note(int week) {
            Saved row = row(week);
            return write(row, new Content(row.content().program(), "Rodilla " + row.version(), row.content().intent(), ""));
        }

        Case intent(int week) {
            Saved row = row(week);
            return write(row, new Content(row.content().program(), "", "DELOAD", ""));
        }

        Case empty(int week) {
            return save(week, List.of());
        }

        Case publish(int week) {
            return save(week, 80).publishSaved(week);
        }

        Case publishSaved(int week) {
            weeks.publish(coach, link, week(week), new Publish(row(week).version()));
            return this;
        }

        Case publishMany(int... of) {
            weeks.publishMany(coach, link, new PublishMany(IntStream.of(of)
                    .mapToObj(w -> new WeekVersion(week(w), row(w).version())).toList()));
            return this;
        }

        Case repeat(int source, Integer... targets) {
            weeks.repeat(coach, link, JsonMapper.shared().convertValue(Map.of("source", week(source),
                    "targets", Stream.of(targets).map(PublishedLoadsIntegrationTest.this::week).toList()), Repeat.class));
            return this;
        }

        Case repeatPrevious(int week) {
            weeks.repeatPrevious(coach, link, week(week));
            return this;
        }

        Case withdraw(int week) {
            UUID assignment = row(week).assignmentId();
            empty(week);
            assignments.end(link(), assignment);
            return this;
        }

        Case refused(Runnable step) {
            assertThatThrownBy(step::run).isInstanceOf(InvalidInputException.class).hasMessageContaining("Falta el TM");
            return this;
        }

        UUID template(int length) {
            return library = programs.createLibraryProgram(coach, new Program(null, "Fuerza", null, length, IntStream.rangeClosed(1, length)
                    .mapToObj(w -> day(w, w == 1 ? today.getDayOfWeek().getValue() : 1, percent(80))).toList(), null, "READY")).id();
        }

        Case assign(int length) {
            return assignFrom(week(1), length);
        }

        Case assignFrom(LocalDate from, int length) {
            assign(template(length), from);
            return this;
        }

        void assign(UUID program, LocalDate from) {
            assignments.assign(link(), new AssignRequest(program, from, null, true));
        }

        /** What the web does: opens the athlete's copy, with its kilos, and publishes it again from its first day. */
        Case adapt() {
            Assignment given = assignments.list(link()).getFirst();
            assignments.adapt(link(), given.id(), new AdaptRequest(assignments.plan(link(), given.id()), given.startDate()));
            return this;
        }

        Case deleteLibrary() {
            programs.deleteLibraryProgram(coach, library);
            return this;
        }

        Case train() {
            UUID day = athletes.today(client, today).stream().filter(p -> p.day() != null).findFirst().orElseThrow().day().id();
            long now = System.currentTimeMillis();
            jdbc.update("INSERT INTO workouts (id, user_email, name, started_at, finished_at, program_day_id) VALUES (?, ?, 'Hecho', ?, ?, ?)",
                    UUID.randomUUID().toString(), client, now - 1000, now, day);
            return this;
        }

        private Day athleteDay(LocalDate date) {
            return athletes.today(client, date).stream().filter(p -> p.day() != null).findFirst()
                    .map(p -> new Day(1, p.dayIndex(), p.day().name(), null, p.day().exercises())).orElse(null);
        }

        /** The kilos of the first session of the week from {@code from}. */
        String athlete(LocalDate from) {
            return dates(from).stream().map(this::athleteDay).filter(java.util.Objects::nonNull).findFirst()
                    .map(PublishedLoadsIntegrationTest::text).orElse("-");
        }

        /** The days with something to train: Mondays, and the weekday of today in a template's first week. */
        List<LocalDate> dates(LocalDate from) {
            if (from.equals(today)) return List.of(today);
            return from.datesUntil(from.with(TemporalAdjusters.next(DayOfWeek.MONDAY))).filter(date -> !date.isBefore(today)
                    && (date.getDayOfWeek() == DayOfWeek.MONDAY || date.getDayOfWeek() == today.getDayOfWeek())).toList();
        }

        List<Load> loads(LocalDate from) {
            return dates(from).stream().map(this::athleteDay).filter(java.util.Objects::nonNull)
                    .map(day -> day.exercises().getFirst().prescription().load()).toList();
        }

        List<String> view() {
            return IntStream.range(0, WEEKS).mapToObj(w -> dates(week(w)).stream().map(date -> text(athleteDay(date))).toList().toString()).toList();
        }

        List<Integer> outdatedWeeks() {
            OutdatedLoads found = weeks.outdatedLoads(coach, link);
            return Stream.concat(found.weeks().stream(), found.programs().stream().flatMap(p -> p.weeks().stream()))
                    .distinct().sorted().map(week -> (int) ChronoUnit.WEEKS.between(monday, week)).toList();
        }

        /** Every day from today on: Planificación shows the week published by hand or, without one, the program. */
        void check(String log) {
            List<Assignment> all = new ArrayList<>(assignments.list(link()));
            all.removeIf(a -> "ENDED".equals(a.status()));
            Map<UUID, Program> plans = all.stream().collect(Collectors.toMap(Assignment::id, a -> assignments.plan(link(), a.id())));
            List<Saved> block = weeks.block(coach, link, monday, WEEKS).weeks();
            for (int w = 0; w < WEEKS; w++) {
                Saved row = block.get(w);
                if (w == 1) assertThat(row).as("suelta y en el bloque").isEqualTo(row(w));
                // Not published yet: the coach reads the draft, and the athlete has what was given before.
                if (row.publishedVersion() != null && row.publishedVersion() != row.version()) continue;
                for (LocalDate date : dates(week(w))) {
                    int index = date.getDayOfWeek().getValue();
                    Day shown = row.publishedVersion() != null
                            ? row.content().program().days().stream().filter(d -> d.dayIndex() == index).findFirst().orElse(null)
                            : program(all, plans, date);
                    assertThat(text(shown)).as("semana %d, %s: %s", w, date, log).isEqualTo(text(athleteDay(date)));
                }
            }
        }

        private Day program(List<Assignment> all, Map<UUID, Program> plans, LocalDate date) {
            for (Assignment a : all) {
                if (date.isBefore(a.startDate()) || (a.effectiveUntil() != null && !date.isBefore(a.effectiveUntil()))) continue;
                int week = (int) ChronoUnit.WEEKS.between(a.startDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)), date) + 1;
                for (Day day : plans.get(a.id()).days())
                    if (day.week() == week && day.dayIndex() == date.getDayOfWeek().getValue()) return day;
            }
            return null;
        }
    }

    private String user() {
        String email = UUID.randomUUID() + "@kilos.test";
        users.ensureUserExists(email, "Kilos Test", null);
        return email;
    }
}
