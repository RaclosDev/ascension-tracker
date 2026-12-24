package com.ascension.service;

import com.ascension.util.AppClock;
import com.ascension.dto.ProgramDtos.AssignRequest;
import com.ascension.dto.ProgramDtos.AdaptRequest;
import com.ascension.dto.ProgramDtos.Assignment;
import com.ascension.dto.ProgramDtos.Day;
import com.ascension.dto.ProgramDtos.Program;
import com.ascension.exception.EntityNotFoundException;
import com.ascension.exception.InvalidInputException;
import com.ascension.service.CoachAccessPolicy.ClientAccess;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Assigns a coach's library program to a client by copying it: the client owns the copy, so later
 * edits or deletion of the original never change what the client was given. Callers resolve the
 * link through {@link CoachAccessPolicy} first, which enforces the client's consent.
 */
@Service
public class ProgramAssignmentService {

    /** Copies one athlete may be given in a month. Every publication makes one and none is deleted: a lifetime limit would one day stop their coach. */
    static final int MAX_COPIES_PER_MONTH = 200;
    private static final int MAX_START_OFFSET_DAYS = 365;

    private static final String SELECT = """
            SELECT a.id, a.program_id, p.source_program_id, p.name, p.weeks, a.start_date,
                   CASE WHEN a.status = 'ENDED' THEN 'ENDED'
                        WHEN a.effective_until <= CURRENT_DATE THEN 'ENDED'
                        WHEN a.start_date > CURRENT_DATE THEN 'SCHEDULED' ELSE 'ACTIVE' END AS status,
                   a.created_at, a.effective_until, COALESCE(a.ended_at,
                     CASE WHEN a.effective_until <= CURRENT_DATE THEN a.effective_until::timestamptz END) AS ended_at,
                   EXISTS (SELECT 1 FROM coach_week_plans wp WHERE wp.assignment_id = a.id) AS own_week
            FROM program_assignments a JOIN programs p ON p.id = a.program_id
            """;

    private final JdbcTemplate jdbcTemplate;
    private final ProgramService programService;
    private final ProgramSchedule schedule;
    private final PrescriptionService prescriptions;

    public ProgramAssignmentService(JdbcTemplate jdbcTemplate, ProgramService programService, ProgramSchedule schedule, PrescriptionService prescriptions) {
        this.jdbcTemplate = jdbcTemplate;
        this.programService = programService;
        this.schedule = schedule;
        this.prescriptions = prescriptions;
    }

    @Transactional(readOnly = true)
    public List<Assignment> list(ClientAccess access) {
        return jdbcTemplate.query(SELECT + " WHERE a.coach_link_id = ? ORDER BY a.created_at DESC",
                ProgramAssignmentService::assignment, access.linkId());
    }

    @Transactional
    public Assignment assign(ClientAccess access, AssignRequest request) {
        validateDate(request.startDate());
        schedule.lockActive(access.linkId());
        List<UUID> found = jdbcTemplate.queryForList(
                "SELECT id FROM programs WHERE id = ? AND owner_user_id = ? AND is_library FOR UPDATE",
                UUID.class, request.programId(), access.coachUserId());
        if (found.isEmpty()) {
            throw new EntityNotFoundException("Programa no encontrado");
        }
        requireCopyCapacity(access.clientUserId());
        Program original = programService.readProgram(request.programId());
        if (!"READY".equals(original.status())) {
            throw new InvalidInputException("El programa es un borrador. Márcalo como listo antes de asignarlo.");
        }
        ProgramService.validateReady(original);
        if (request.programUpdatedAt() != null && !request.programUpdatedAt().equals(original.updatedAt())) {
            throw new OptimisticLockingFailureException("El programa ha cambiado. Revisa la vista previa antes de asignarlo.");
        }
        UUID copyId = programService.insertProgram(access.clientUserId(), prescriptions.snapshot(prescriptions.inEffortOf(original, access.linkId()), access.linkId()), false, original.id());
        if (Boolean.TRUE.equals(request.replaceWeeks())) clearWeeks(access.linkId(), request.startDate(), original.weeks());
        return createAssignment(access, copyId, request.startDate());
    }

    /** Weeks written by hand are shown before the program they fall in: left there, they would hide it. */
    private void clearWeeks(UUID linkId, LocalDate startDate, int weeks) {
        LocalDate first = startDate.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate current = AppClock.today().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate from = first.isBefore(current) ? current : first;
        LocalDate until = first.plusWeeks(weeks);
        jdbcTemplate.update("DELETE FROM coach_week_plans WHERE link_id = ? AND week_start >= ? AND week_start < ?",
                linkId, from, until);
        jdbcTemplate.update("UPDATE coach_week_plans SET linked_from = NULL WHERE link_id = ? AND linked_from >= ? AND linked_from < ?",
                linkId, from, until);
    }

    @Transactional(readOnly = true)
    public Program plan(ClientAccess access, UUID assignmentId) {
        return programService.readProgram(requireAssignment(access, assignmentId, false).programId());
    }

    @Transactional
    public Assignment publishWeek(ClientAccess access, Program program, LocalDate startDate) {
        validateDate(startDate);
        ProgramService.validate(program);
        ProgramService.validateReady(program);
        schedule.lockActive(access.linkId());
        requireCopyCapacity(access.clientUserId());
        Rest rest = rest(access, startDate);
        UUID copy = programService.insertProgram(access.clientUserId(), prescriptions.snapshot(program, access.linkId()), false, null);
        Assignment week = createAssignment(access, copy, startDate);
        if (rest == null) return week;
        // The week replaces only its own week: the program it fell in carries on from the next Monday.
        LocalDate next = startDate.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).plusWeeks(1);
        jdbcTemplate.update("UPDATE program_assignments SET effective_until = ? WHERE id = ?", next, week.id());
        UUID restCopy = programService.insertProgram(access.clientUserId(), rest.program(), false, rest.sourceProgramId());
        jdbcTemplate.update("""
                INSERT INTO program_assignments (program_id, client_user_id, coach_user_id, coach_link_id,
                                                 start_date, effective_until, status)
                VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')
                """, restCopy, access.clientUserId(), access.coachUserId(), access.linkId(), next, rest.until());
        return jdbcTemplate.queryForObject(SELECT + " WHERE a.id = ?", ProgramAssignmentService::assignment, week.id());
    }

    /**
     * The days of the week of {@code monday} the athlete has already been through, by day of the week and as the
     * plan in force each day had them. Today counts once it is trained.
     */
    @Transactional(readOnly = true)
    public Map<Integer, Day> lived(UUID linkId, LocalDate monday, LocalDate today) {
        Map<Integer, Day> lived = new TreeMap<>();
        jdbcTemplate.query("""
                SELECT DISTINCT ON (d.day_index) d.day_index, d.week, a.program_id
                FROM program_assignments a JOIN program_days d ON d.program_id = a.program_id
                CROSS JOIN LATERAL (SELECT date_trunc('week', a.start_date)::date + (d.week - 1) * 7 + d.day_index - 1 AS day,
                    EXISTS (SELECT 1 FROM workouts w WHERE w.program_day_id = d.id) AS trained) t
                WHERE a.coach_link_id = ? AND t.day >= ? AND t.day <= ?
                  AND (t.trained OR (t.day < ? AND t.day >= a.start_date
                    AND (a.effective_until IS NULL OR t.day < a.effective_until)
                    AND (a.ended_at IS NULL OR t.day < a.ended_at::date)))
                ORDER BY d.day_index, t.trained DESC, a.created_at DESC
                """, rs -> {
            int index = rs.getInt("day_index");
            int week = rs.getInt("week");
            programService.readProgram(rs.getObject("program_id", UUID.class)).days().stream()
                    .filter(d -> d.week() == week && d.dayIndex() == index).findFirst()
                    .ifPresent(d -> lived.put(index, new Day(1, index, d.name(), d.notes(), d.exercises())));
        }, linkId, monday, today, today);
        return lived;
    }

    private record Rest(Program program, UUID sourceProgramId, LocalDate until) {
    }

    /** The weeks after {@code startDate}'s week of the multi-week program running by its end, renumbered from 1. */
    private Rest rest(ClientAccess access, LocalDate startDate) {
        LocalDate monday = startDate.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        List<Rest> found = jdbcTemplate.query("""
                SELECT a.program_id, p.source_program_id, p.weeks, a.start_date, a.effective_until
                FROM program_assignments a JOIN programs p ON p.id = a.program_id
                WHERE a.coach_link_id = ? AND a.status = 'ACTIVE' AND a.start_date < ?
                  AND (a.effective_until IS NULL OR a.effective_until > ?)
                ORDER BY a.start_date DESC, a.created_at DESC LIMIT 1
                """, (rs, n) -> {
                    LocalDate first = rs.getObject("start_date", LocalDate.class)
                            .with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
                    int done = (int) (ChronoUnit.DAYS.between(first, monday) / 7) + 1;
                    int left = rs.getInt("weeks") - done;
                    LocalDate until = rs.getObject("effective_until", LocalDate.class);
                    if (left < 1 || (until != null && !until.isAfter(monday.plusWeeks(1)))) return null;
                    Program whole = programService.readProgram(rs.getObject("program_id", UUID.class));
                    List<Day> days = whole.days().stream().filter(d -> d.week() > done)
                            .map(d -> new Day(d.week() - done, d.dayIndex(), d.name(), d.notes(), d.exercises()))
                            .toList();
                    return new Rest(new Program(null, whole.name(), whole.notes(), left, days, null, "READY"),
                            rs.getObject("source_program_id", UUID.class), until);
                }, access.linkId(), monday.plusWeeks(1), startDate);
        return found.isEmpty() ? null : found.getFirst();
    }

    @Transactional
    public Assignment adapt(ClientAccess access, UUID assignmentId, AdaptRequest request) {
        validateDate(request.startDate());
        if (request.startDate().isBefore(AppClock.today())) {
            throw new InvalidInputException("La adaptación debe empezar hoy o más adelante; el historial anterior se conserva.");
        }
        ProgramService.validate(request.program());
        ProgramService.validateReady(request.program());
        schedule.lockActive(access.linkId());
        Assignment original = requireAssignment(access, assignmentId, true);
        if ("ENDED".equals(original.status())) {
            throw new OptimisticLockingFailureException(
                    "Esta asignación ya ha terminado. Abre el programa actual del atleta antes de publicar cambios.");
        }
        requireCopyCapacity(access.clientUserId());
        UUID copyId = programService.insertProgram(access.clientUserId(), prescriptions.snapshot(request.program(), access.linkId()), false,
                original.sourceProgramId());
        if ("SCHEDULED".equals(original.status())) schedule.end(original.id());
        return createAssignment(access, copyId, request.startDate());
    }

    private Assignment requireAssignment(ClientAccess access, UUID assignmentId, boolean lock) {
        List<Assignment> found = jdbcTemplate.query(SELECT +
                        " WHERE a.id = ? AND a.coach_link_id = ?" + (lock ? " FOR UPDATE OF a" : ""),
                ProgramAssignmentService::assignment, assignmentId, access.linkId());
        if (found.isEmpty()) throw new EntityNotFoundException("Asignación no encontrada");
        return found.getFirst();
    }

    private Assignment createAssignment(ClientAccess access, UUID copyId, LocalDate startDate) {
        Integer weeks = jdbcTemplate.queryForObject("SELECT weeks FROM programs WHERE id = ?", Integer.class, copyId);
        LocalDate until = schedule.prepare(access.linkId(), startDate, weeks == null ? 1 : weeks);
        UUID id = jdbcTemplate.queryForObject("""
                INSERT INTO program_assignments (program_id, client_user_id, coach_user_id, coach_link_id,
                                                 start_date, effective_until, status)
                VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE') RETURNING id
                """, UUID.class, copyId, access.clientUserId(), access.coachUserId(), access.linkId(),
                startDate, until);
        return jdbcTemplate.queryForObject(SELECT + " WHERE a.id = ?", ProgramAssignmentService::assignment, id);
    }

    @Transactional
    public void end(ClientAccess access, UUID assignmentId) {
        schedule.lockActive(access.linkId());
        Assignment assignment = requireAssignment(access, assignmentId, true);
        int updated = "ENDED".equals(assignment.status()) ? 0 : schedule.end(assignmentId);
        if (updated == 0) {
            throw new EntityNotFoundException("Asignación no encontrada");
        }
    }

    private void requireCopyCapacity(UUID clientId) {
        Integer copies = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM programs WHERE owner_user_id = ? AND NOT is_library AND created_at > now() - INTERVAL '30 days'", Integer.class, clientId);
        if (copies != null && copies >= MAX_COPIES_PER_MONTH) {
            throw new InvalidInputException("Has publicado demasiadas veces para este atleta este mes. Inténtalo más adelante.");
        }
    }

    private static void validateDate(LocalDate startDate) {
        LocalDate today = AppClock.today();
        if (startDate.isBefore(today.minusDays(MAX_START_OFFSET_DAYS))
                || startDate.isAfter(today.plusDays(MAX_START_OFFSET_DAYS))) {
            throw new InvalidInputException("La fecha de inicio debe estar a menos de un año de hoy");
        }
    }

    private static Assignment assignment(ResultSet rs, int n) throws SQLException {
        Timestamp ended = rs.getTimestamp("ended_at");
        return new Assignment(rs.getObject("id", UUID.class), rs.getObject("program_id", UUID.class),
                rs.getObject("source_program_id", UUID.class), rs.getString("name"), rs.getInt("weeks"),
                rs.getObject("start_date", LocalDate.class), rs.getString("status"),
                rs.getTimestamp("created_at").toInstant(), ended == null ? null : ended.toInstant(),
                rs.getObject("effective_until", LocalDate.class), rs.getBoolean("own_week"));
    }
}
