package com.ascension.service;

import com.ascension.util.AppClock;
import com.ascension.dto.CoachWeekDtos.*;
import com.ascension.dto.ProgramDtos.Day;
import com.ascension.dto.ProgramDtos.Program;
import com.ascension.exception.InvalidInputException;
import com.ascension.util.Emails;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CoachWeekService {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final RowMapper<Saved> MAPPER = (rs, n) -> new Saved(
            rs.getObject("link_id", UUID.class), rs.getObject("week_start", LocalDate.class),
            JSON.readValue(rs.getString("content"), Content.class), rs.getInt("version"),
            rs.getObject("assignment_id", UUID.class), rs.getObject("published_version", Integer.class),
            rs.getTimestamp("updated_at").toInstant(), rs.getObject("linked_from", LocalDate.class));
    private static final int MAX_BLOCK_WEEKS = 12;
    private final JdbcTemplate jdbc;
    private final CoachAccessPolicy access;
    private final ProgramSchedule schedule;
    private final ProgramAssignmentService assignments;
    private final PublishedLoads loads;

    // Reading client data also records the coach's access for the client.
    @Transactional
    public Saved get(String email, UUID link, LocalDate week) {
        access.require(email, link, CoachAccessPolicy.Action.VIEW_PROGRAMS);
        validateWeek(week);
        return shown(link, week);
    }

    @Transactional
    public Saved save(String email, UUID link, LocalDate week, Save request) {
        access.require(email, link, CoachAccessPolicy.Action.ASSIGN_PROGRAM);
        validateEditableWeek(week);
        schedule.lockActive(link);
        Saved previous = current(link, week);
        requireVersion(previous, request.expectedVersion());
        ProgramService.validate(request.content().program());
        if (request.content().program().weeks() != 1)
            throw new InvalidInputException("El borrador semanal debe contener una sola semana.");
        // Editing a week's sessions by hand stops it from following the week it repeated; its type or notes do not.
        boolean sameSessions = PublishedLoads.withoutKilos(previous.content().program()).days()
                .equals(PublishedLoads.withoutKilos(request.content().program()).days());
        write(link, week, request.content(), sameSessions ? previous.linkedFrom() : null);
        if (!sameSessions) updateFollowers(link, week, List.of(week), request.content().program());
        return shown(link, week);
    }

    /**
     * Weeks that repeat one of these follow it, each keeping its own notes and intent, and so do the ones that
     * repeat those. Each week is written once: two that repeat each other end there. A week left without
     * sessions has nothing to repeat: those that followed it keep theirs and go on by themselves.
     */
    private void updateFollowers(UUID link, LocalDate source, List<LocalDate> changed, Program program) {
        if (program.days().stream().allMatch(day -> day.exercises().isEmpty())) {
            changed.forEach(week -> jdbc.update(
                    "UPDATE coach_week_plans SET linked_from = NULL WHERE link_id = ? AND linked_from = ?", link, week));
            return;
        }
        var written = new HashSet<>(changed);
        written.add(source);
        var pending = new ArrayDeque<>(changed);
        while (!pending.isEmpty()) {
            LocalDate week = pending.remove();
            for (Saved follower : jdbc.query("""
                    SELECT * FROM coach_week_plans WHERE link_id = ? AND linked_from = ? AND week_start >= ?
                    """, MAPPER, link, week, thisMonday())) {
                if (!written.add(follower.weekStart())) continue;
                write(link, follower.weekStart(), repeated(link, program, follower), week);
                pending.add(follower.weekStart());
            }
        }
    }

    @Transactional
    public Saved publish(String email, UUID link, LocalDate week, Publish request) {
        var client = access.require(email, link, CoachAccessPolicy.Action.ASSIGN_PROGRAM);
        schedule.lockActive(link);
        return publishLocked(client, week, request.expectedVersion());
    }

    /**
     * The week before, copied into an empty week and published in one go: the coach whose plan does
     * not change delivers next week without opening the file. A week already started by hand is never
     * touched.
     */
    @Transactional
    public Saved repeatPrevious(String email, UUID link, LocalDate week) {
        return repeatPrevious(email, link, week, false);
    }

    /** The same with the week before as the athlete was given it: edits not published yet stay out. */
    @Transactional
    public Saved repeatGiven(String email, UUID link, LocalDate week) {
        return repeatPrevious(email, link, week, true);
    }

    private Saved repeatPrevious(String email, UUID link, LocalDate week, boolean given) {
        var client = access.require(email, link, CoachAccessPolicy.Action.ASSIGN_PROGRAM);
        validateEditableWeek(week);
        schedule.lockActive(link);
        Saved target = current(link, week);
        if (target.version() != 0)
            throw new InvalidInputException("Esa semana ya está empezada: ábrela para terminarla.");
        LocalDate previous = week.minusWeeks(1);
        Saved source = current(link, previous);
        if (source.version() == 0) throw new InvalidInputException("No hay semana anterior que repetir.");
        boolean asGiven = !given || Integer.valueOf(source.version()).equals(source.publishedVersion());
        write(link, week, repeated(link, asGiven ? source.content().program() : givenProgram(link, previous), target),
                asGiven ? previous : null);
        return publishLocked(client, week, current(link, week).version());
    }

    private Program givenProgram(UUID link, LocalDate week) {
        return jdbc.query("""
                SELECT published_content FROM coach_week_plans WHERE link_id = ? AND week_start = ?
                  AND published_version IS NOT NULL AND published_content IS NOT NULL
                """, (rs, n) -> JSON.readValue(rs.getString(1), Content.class).program(), link, week).stream().findFirst()
                .orElseThrow(() -> new InvalidInputException("No hay semana anterior que repetir."));
    }

    /** The weeks from {@code from}, saved or not, with the athlete's block when there is one. */
    @Transactional
    public Block block(String email, UUID link, LocalDate from, int weeks) {
        access.require(email, link, CoachAccessPolicy.Action.VIEW_PROGRAMS);
        validateWeek(from);
        if (weeks < 1 || weeks > MAX_BLOCK_WEEKS)
            throw new InvalidInputException("Puedes ver de 1 a 12 semanas a la vez.");
        return new Block(definition(link), loads.shown(range(link, from, weeks)));
    }

    @Transactional
    public BlockDefinition saveBlock(String email, UUID link, BlockDefinition block) {
        access.require(email, link, CoachAccessPolicy.Action.ASSIGN_PROGRAM);
        validateWeek(block.startWeek());
        jdbc.update("""
                INSERT INTO coach_blocks (link_id, name, start_week, weeks) VALUES (?, ?, ?, ?)
                ON CONFLICT (link_id) DO UPDATE SET name = EXCLUDED.name, start_week = EXCLUDED.start_week,
                    weeks = EXCLUDED.weeks, updated_at = NOW()
                """, link, block.name().strip(), block.startWeek(), block.weeks());
        return definition(link);
    }

    @Transactional
    public void deleteBlock(String email, UUID link) {
        access.require(email, link, CoachAccessPolicy.Action.ASSIGN_PROGRAM);
        jdbc.update("DELETE FROM coach_blocks WHERE link_id = ?", link);
    }

    /** Publishes several weeks together: either all of them reach the athlete or none does. */
    @Transactional
    public List<Saved> publishMany(String email, UUID link, PublishMany request) {
        var client = access.require(email, link, CoachAccessPolicy.Action.ASSIGN_PROGRAM);
        schedule.lockActive(link);
        List<WeekVersion> weeks = request.weeks().stream().sorted(Comparator.comparing(WeekVersion::week)).toList();
        if (weeks.stream().map(WeekVersion::week).distinct().count() != weeks.size())
            throw new InvalidInputException("Cada semana solo puede publicarse una vez.");
        List<Saved> published = new ArrayList<>();
        for (WeekVersion week : weeks) published.add(publishLocked(client, week.week(), week.expectedVersion()));
        return published;
    }

    /**
     * What the athlete has from today on with the kilos of an earlier training max: weeks published by hand and
     * programs. Weeks with edits not yet published are left out: publishing them already uses the current one.
     */
    @Transactional
    public OutdatedLoads outdatedLoads(String email, UUID link) {
        access.require(email, link, CoachAccessPolicy.Action.VIEW_PROGRAMS);
        return described(refreshable(link));
    }

    /** Gives them the kilos of the current training max; what is already trained keeps its own. */
    @Transactional
    public OutdatedLoads refreshLoads(String email, UUID link) {
        access.require(email, link, CoachAccessPolicy.Action.ASSIGN_PROGRAM);
        schedule.lockActive(link);
        List<PublishedLoads.Outdated> outdated = refreshable(link);
        loads.renew(outdated);
        return described(outdated);
    }

    private List<PublishedLoads.Outdated> refreshable(UUID link) {
        return loads.outdated(link).stream().filter(exercise -> !exercise.edited()).toList();
    }

    private static OutdatedLoads described(List<PublishedLoads.Outdated> outdated) {
        Map<String, List<LocalDate>> programs = new LinkedHashMap<>();
        outdated.stream().filter(exercise -> exercise.ownWeek() == null).forEach(exercise ->
                programs.computeIfAbsent(exercise.programName(), name -> new ArrayList<>()).add(exercise.week()));
        return new OutdatedLoads(outdated.stream().map(PublishedLoads.Outdated::ownWeek).filter(Objects::nonNull)
                .distinct().toList(), programs.entrySet().stream()
                .map(program -> new OutdatedProgram(program.getKey(), program.getValue().stream().distinct().toList())).toList());
    }

    /** Copies one week's sessions onto others, which then follow it until they are edited by hand. */
    @Transactional
    public List<Saved> repeat(String email, UUID link, Repeat request) {
        access.require(email, link, CoachAccessPolicy.Action.ASSIGN_PROGRAM);
        validateWeek(request.source());
        if (new HashSet<>(request.targets()).size() != request.targets().size()
                || request.targets().contains(request.source()))
            throw new InvalidInputException("Elige semanas distintas de la que repites.");
        request.targets().forEach(CoachWeekService::validateEditableWeek);
        schedule.lockActive(link);
        Saved source = current(link, request.source());
        if (source.version() == 0) throw new InvalidInputException("Prepara la semana antes de repetirla.");
        List<LocalDate> targets = request.targets().stream().sorted().toList();
        if (request.expectedVersions() != null) for (LocalDate target : targets)
            requireVersion(current(link, target), request.expectedVersions().getOrDefault(target, 0));
        for (LocalDate target : targets)
            write(link, target, repeated(link, source.content().program(), current(link, target)), request.source());
        updateFollowers(link, request.source(), targets, source.content().program());
        return loads.shown(targets.stream().map(target -> current(link, target)).toList());
    }

    @Transactional(readOnly = true)
    public List<Saved> exportFor(String email) {
        // Private planning notes belong only to the coach; published prescriptions are in the client's programs.
        return jdbc.query("""
                SELECT p.* FROM coach_week_plans p JOIN coach_clients c ON c.id = p.link_id
                JOIN users u ON u.id = c.coach_user_id WHERE u.email = ? ORDER BY week_start
                """, MAPPER, Emails.normalize(email));
    }

    private Saved publishLocked(CoachAccessPolicy.ClientAccess client, LocalDate week, int expectedVersion) {
        validateEditableWeek(week);
        UUID link = client.linkId();
        Saved draft = current(link, week);
        requireVersion(draft, expectedVersion);
        if (draft.version() == 0) throw new InvalidInputException("Guarda el borrador antes de publicar.");
        if (Integer.valueOf(draft.version()).equals(draft.publishedVersion())) return shown(link, week);
        LocalDate start = week.isBefore(AppClock.today()) ? AppClock.today() : week;
        // Days already elapsed are retained in the draft for review, but never republished as overdue work.
        var assigned = assignments.publishWeek(client, draft.content().program(), start);
        jdbc.update("""
                UPDATE coach_week_plans SET assignment_id = ?, published_version = version,
                    published_content = %s, updated_at = NOW()
                WHERE link_id = ? AND week_start = ?
                """.formatted(given("content", "CAST(? AS uuid)")), assigned.id(), assigned.id(), link, week);
        return shown(link, week);
    }

    /** What the athlete was given: the week, the copy that carried it and how their effort was asked for then. */
    private static String given(String content, String assignment) {
        return content + " || jsonb_build_object('assignment', " + assignment + ", 'effortMethod', "
                + "(SELECT cc.coaching_setup ->> 'effortMethod' FROM coach_clients cc WHERE cc.id = coach_week_plans.link_id))";
    }

    /**
     * Undoing the edits of a published week leaves it published, with the kilos it had: the athlete already has
     * exactly that. So does writing only what the coach alone reads.
     */
    private void write(UUID link, LocalDate week, Content given, LocalDate linkedFrom) {
        Content content = new Content(PublishedLoads.withoutKilos(given.program()), given.privateNotes(),
                given.intent(), given.decision());
        jdbc.update("""
                INSERT INTO coach_week_plans (link_id, week_start, content, linked_from) VALUES (?, ?, CAST(? AS jsonb), ?)
                ON CONFLICT (link_id, week_start) DO UPDATE SET content = EXCLUDED.content,
                    linked_from = EXCLUDED.linked_from, version = coach_week_plans.version + 1, updated_at = NOW(),
                    published_version = CASE
                        WHEN coach_week_plans.published_version IS NOT NULL
                            AND coach_week_plans.published_content - 'privateNotes' - 'decision'
                                = (%s) - 'privateNotes' - 'decision'
                        THEN coach_week_plans.version + 1 ELSE coach_week_plans.published_version END
                """.formatted(given("EXCLUDED.content", "coach_week_plans.assignment_id")),
                link, week, JSON.writeValueAsString(content), linkedFrom);
    }

    /** The source's sessions under the target week's own name, notes and intent. */
    private Content repeated(UUID link, Program source, Saved target) {
        Content own = target.content();
        // The sessions come from the source; the note to the athlete is each week's own, like its type.
        return new Content(new Program(null, own.program().name(), own.program().notes(), 1,
                withLived(link, target.weekStart(), source.days()), null,
                source.status()), own.privateNotes(), own.intent(), own.decision());
    }

    /** Copying onto the week under way leaves the days already gone as the athlete had them. */
    private List<Day> withLived(UUID link, LocalDate week, List<Day> days) {
        if (!week.equals(thisMonday())) return days;
        LocalDate today = AppClock.today();
        Map<Integer, Day> lived = assignments.lived(link, week, today);
        List<Day> all = new ArrayList<>(lived.values());
        days.stream().filter(day -> !lived.containsKey(day.dayIndex())
                && day.dayIndex() >= today.getDayOfWeek().getValue()).forEach(all::add);
        all.sort(Comparator.comparing(Day::dayIndex));
        return all;
    }

    private BlockDefinition definition(UUID link) {
        return jdbc.query("SELECT name, start_week, weeks FROM coach_blocks WHERE link_id = ?",
                (rs, n) -> new BlockDefinition(rs.getString("name"), rs.getObject("start_week", LocalDate.class),
                        rs.getInt("weeks")), link).stream().findFirst().orElse(null);
    }

    private List<Saved> range(UUID link, LocalDate from, int weeks) {
        Map<LocalDate, Saved> saved = jdbc.query("""
                SELECT * FROM coach_week_plans WHERE link_id = ? AND week_start >= ? AND week_start < ?
                """, MAPPER, link, from, from.plusWeeks(weeks)).stream()
                .collect(Collectors.toMap(Saved::weekStart, Function.identity()));
        List<Saved> all = new ArrayList<>();
        for (int i = 0; i < weeks; i++) {
            LocalDate week = from.plusWeeks(i);
            all.add(saved.getOrDefault(week, empty(link, week)));
        }
        return all;
    }

    /** The week with the kilos the athlete has, when it is published. */
    private Saved shown(UUID link, LocalDate week) {
        return loads.shown(List.of(current(link, week))).getFirst();
    }

    private Saved current(UUID link, LocalDate week) {
        return jdbc.query("SELECT * FROM coach_week_plans WHERE link_id = ? AND week_start = ?", MAPPER, link, week)
                .stream().findFirst().orElseGet(() -> empty(link, week));
    }

    private static Saved empty(UUID link, LocalDate week) {
        return new Saved(link, week,
                new Content(new Program(null, "Semana del " + week, null, 1, List.of(), null, "DRAFT"),
                        "", "BUILD", ""), 0, null, null, null, null);
    }

    private static void requireVersion(Saved previous, int expected) {
        if (previous.version() != expected)
            throw new OptimisticLockingFailureException("Otra sesión ha cambiado esta semana. Tus cambios se conservan; revisa ambas versiones.");
    }

    private static void validateWeek(LocalDate week) {
        if (week.getDayOfWeek() != DayOfWeek.MONDAY)
            throw new InvalidInputException("La semana debe empezar en lunes.");
    }

    private static LocalDate thisMonday() {
        return AppClock.today().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }

    private static void validateEditableWeek(LocalDate week) {
        validateWeek(week);
        LocalDate monday = thisMonday();
        if (week.isBefore(monday) || week.isAfter(monday.plusWeeks(52)))
            throw new InvalidInputException("Solo puedes preparar la semana actual y las próximas 52 semanas.");
    }
}
