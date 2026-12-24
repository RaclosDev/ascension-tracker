package com.ascension.service;

import com.ascension.util.Emails;
import com.ascension.dto.CheckinDtos.Answer;
import com.ascension.dto.CheckinDtos.Checkin;
import com.ascension.dto.CheckinDtos.CheckinExport;
import com.ascension.dto.CheckinDtos.CheckinRequest;
import com.ascension.dto.CheckinDtos.ClientCheckin;
import com.ascension.dto.CheckinDtos.CoachComment;
import com.ascension.dto.CheckinDtos.PendingCheckin;
import com.ascension.dto.CheckinDtos.Template;
import com.ascension.dto.CheckinDtos.TemplateRequest;
import com.ascension.dto.CheckinDtos.Update;
import com.ascension.dto.CheckinDtos.UpdateRequest;
import com.ascension.dto.CoachDtos.Person;
import com.ascension.dto.CoachSetupDtos.Setup;
import com.ascension.exception.EntityNotFoundException;
import com.ascension.exception.InvalidInputException;
import com.ascension.service.CoachAccessPolicy.ClientAccess;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Weekly check-ins. Each coach has one set of questions; the client answers them once a week per
 * coach and can change the answers until the coach replies. The questions are copied into each
 * check-in, so editing the template never rewrites what a client already answered.
 */
@Service
public class CheckinService {

    static final List<String> DEFAULT_QUESTIONS = List.of(
            "¿Qué ha ido bien esta semana?",
            "¿Qué te ha costado más?",
            "¿Alguna molestia o lesión?");
    /** Added to the check-in of the last week of the athlete's block. */
    static final List<String> BLOCK_END_QUESTIONS = List.of(
            "Fin de bloque: ¿qué ha ido mejor en estas semanas?",
            "Fin de bloque: ¿qué cambiarías para el siguiente?");
    private static final int MAX_QUESTIONS = 10;
    private static final int HISTORY_WEEKS = 26;
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<String>> QUESTIONS = new TypeReference<>() {
    };
    private static final TypeReference<List<Answer>> ANSWERS = new TypeReference<>() {
    };

    private static final String COLUMNS = """
            c.id, c.link_id, c.week_start,
            -- The week's own weigh-ins, also those logged after sending it; what was sent stays if they are gone.
            COALESCE((SELECT ROUND(AVG(w.weight)::numeric, 2) FROM coach_clients wl JOIN users wu ON wu.id = wl.client_user_id
                JOIN weight_entries w ON w.user_email = wu.email AND w.date BETWEEN c.week_start AND c.week_start + 6
                WHERE wl.id = c.link_id AND wl.can_view_body), c.weight_avg) AS weight_avg, c.energy, c.sleep, c.training_adherence,
            c.diet_adherence, c.answers::text AS answers, c.notes, c.coach_reply, c.replied_at, c.created_at,
            c.updated_at, c.updates::text AS updates, c.submission_status
            """;

    private final JdbcTemplate jdbcTemplate;

    public CheckinService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    // ---- Coach side ----

    @Transactional(readOnly = true)
    public Template template(String coachEmail) {
        return templateOf(requireCoachId(coachEmail));
    }

    @Transactional
    public Template saveTemplate(String coachEmail, TemplateRequest request) {
        UUID coachId = requireCoachId(coachEmail);
        List<String> questions = request.questions().stream().map(String::strip).toList();
        jdbcTemplate.update("""
                INSERT INTO checkin_templates (coach_user_id, questions) VALUES (?, CAST(? AS jsonb))
                ON CONFLICT (coach_user_id) DO UPDATE SET questions = EXCLUDED.questions, updated_at = NOW()
                """, coachId, JSON.writeValueAsString(questions));
        return new Template(questions, true);
    }

    @Transactional(readOnly = true)
    public Template clientTemplate(ClientAccess access) {
        String questions = jdbcTemplate.queryForObject("SELECT checkin_questions::text FROM coach_clients WHERE id = ?", String.class, access.linkId());
        return questions == null ? new Template(questionsFor(activeLink(access.clientEmail(), access.linkId(), Instant.now())), false) : new Template(JSON.readValue(questions, QUESTIONS), true);
    }

    @Transactional
    public Template saveClientTemplate(ClientAccess access, TemplateRequest request) {
        var questions = request.questions().stream().map(String::strip).toList();
        jdbcTemplate.update("UPDATE coach_clients SET checkin_questions = CAST(? AS jsonb) WHERE id = ?",
                JSON.writeValueAsString(questions), access.linkId());
        return new Template(questions, true);
    }

    @Transactional
    public void resetClientTemplate(ClientAccess access) {
        jdbcTemplate.update("UPDATE coach_clients SET checkin_questions = NULL WHERE id = ?", access.linkId());
    }

    /** The client's check-ins through this link, newest first. The weight is hidden without body consent. */
    @Transactional(readOnly = true)
    public List<Checkin> forCoach(ClientAccess access) {
        return jdbcTemplate.query("""
                SELECT %s FROM checkins c WHERE c.link_id = ? ORDER BY c.week_start DESC LIMIT ?
                """.formatted(COLUMNS), checkin(access.body()), access.linkId(), HISTORY_WEEKS);
    }

    /**
     * For each active client of this coach, the newest check-in without a reply among the
     * {@value #HISTORY_WEEKS} newest (the ones {@link #forCoach} lists), in one query for the whole review list.
     * Reading them is logged per client, as opening each client's check-ins is.
     */
    @Transactional
    public List<PendingCheckin> pendingForCoach(String coachEmail) {
        UUID coachId = requireCoachId(coachEmail);
        List<PendingCheckin> pending = jdbcTemplate.query("""
                SELECT DISTINCT ON (c.link_id) c.link_id, c.id, c.week_start, c.energy, c.sleep, c.answers::text AS answers
                FROM (SELECT c.*, ROW_NUMBER() OVER (PARTITION BY c.link_id ORDER BY c.week_start DESC) AS position
                      FROM checkins c JOIN coach_clients cc ON cc.id = c.link_id
                      WHERE cc.coach_user_id = ? AND cc.status = 'ACTIVE') c
                WHERE c.position <= ? AND c.coach_reply IS NULL
                ORDER BY c.link_id, c.week_start DESC
                """, (rs, n) -> new PendingCheckin(rs.getObject("link_id", UUID.class), rs.getObject("id", UUID.class),
                        rs.getObject("week_start", LocalDate.class), rs.getInt("energy"), rs.getInt("sleep"),
                        JSON.readValue(rs.getString("answers"), ANSWERS)),
                coachId, HISTORY_WEEKS);
        if (!pending.isEmpty()) {
            jdbcTemplate.update("""
                    INSERT INTO coach_access_log (coach_user_id, client_user_id, action, access_date)
                    SELECT cc.coach_user_id, cc.client_user_id, ?, CURRENT_DATE FROM coach_clients cc
                    WHERE cc.coach_user_id = ? AND cc.id IN (%s)
                    ORDER BY cc.id
                    ON CONFLICT (client_user_id, coach_user_id, action, access_date)
                    DO UPDATE SET hits = coach_access_log.hits + 1, last_at = NOW()
                    """.formatted(String.join(",", java.util.Collections.nCopies(pending.size(), "?"))),
                    java.util.stream.Stream.concat(java.util.stream.Stream.of(CoachAccessPolicy.Action.VIEW_CHECKINS.name(), coachId),
                            pending.stream().map(PendingCheckin::linkId)).toArray());
        }
        return pending;
    }

    @Transactional
    public Checkin reply(ClientAccess access, UUID checkinId, String reply, Instant expectedUpdatedAt) {
        List<Checkin> updated = jdbcTemplate.query("""
                UPDATE checkins c SET updates = CASE WHEN c.coach_reply IS NULL THEN c.updates ELSE
                    c.updates || jsonb_build_array(jsonb_build_object('role','COACH','body',c.coach_reply,'createdAt',c.replied_at)) END,
                    coach_reply = ?, replied_at = NOW()
                WHERE c.id = ? AND c.link_id = ? AND (c.coach_reply IS NULL OR c.updated_at > c.replied_at)
                  AND jsonb_array_length(c.updates) < 50
                  AND (?::timestamptz IS NULL OR c.updated_at = ?::timestamptz)
                RETURNING %s
                """.formatted(COLUMNS), checkin(access.body()), reply.strip(), checkinId, access.linkId(),
                expectedUpdatedAt == null ? null : Timestamp.from(expectedUpdatedAt),
                expectedUpdatedAt == null ? null : Timestamp.from(expectedUpdatedAt));
        return onlyReplied(updated, access, checkinId);
    }

    /** Corrects the coach's last reply while the client has written nothing after it. */
    @Transactional
    public Checkin editReply(ClientAccess access, UUID checkinId, String reply, Instant expectedUpdatedAt) {
        Timestamp expected = expectedUpdatedAt == null ? null : Timestamp.from(expectedUpdatedAt);
        return onlyReplied(jdbcTemplate.query("""
                UPDATE checkins c SET coach_reply = ?
                WHERE c.id = ? AND c.link_id = ? AND c.coach_reply IS NOT NULL AND c.updated_at <= c.replied_at
                  AND (?::timestamptz IS NULL OR c.updated_at = ?::timestamptz)
                RETURNING %s
                """.formatted(COLUMNS), checkin(access.body()), reply.strip(), checkinId, access.linkId(), expected, expected),
                access, checkinId);
    }

    private Checkin onlyReplied(List<Checkin> updated, ClientAccess access, UUID checkinId) {
        if (updated.isEmpty()) {
            if (Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                    "SELECT EXISTS(SELECT 1 FROM checkins WHERE id = ? AND link_id = ?)",
                    Boolean.class, checkinId, access.linkId()))) {
                throw new OptimisticLockingFailureException("El check-in ha cambiado o ya tiene respuesta");
            }
            throw new EntityNotFoundException("Check-in no encontrado");
        }
        return updated.get(0);
    }

    // ---- Client side ----

    /** This week's questions from this coach and the check-in already sent, if any. */
    @Transactional(readOnly = true)
    public ClientCheckin current(String clientEmail, UUID linkId, Instant now) {
        Link link = activeLink(clientEmail, linkId, now);
        LocalDate week = weekOf(now.atZone(java.time.ZoneId.of(link.followup().schedule().timeZone())).toLocalDate());
        Checkin sent = find(link, week);
        List<String> questions = sent == null
                ? questionsFor(link, week)
                : sent.answers().stream().map(Answer::question).toList();
        return new ClientCheckin(linkId, link.coach(), week, questions, sent, link.followup(), scoreKeys(link, sent),
                recentComments(link, week, now), link.replyReadAt(), previous(link, week, now));
    }

    /** The earlier week answered last, for as long as a comment on a workout is told. */
    private Checkin previous(Link link, LocalDate week, Instant now) {
        return jdbcTemplate.query("""
                SELECT %s FROM checkins c
                WHERE c.link_id = ? AND c.week_start < ? AND c.coach_reply IS NOT NULL AND c.replied_at > ?
                ORDER BY c.replied_at DESC LIMIT 1
                """.formatted(COLUMNS), checkin(true), link.linkId(), week,
                Timestamp.from(now.minus(java.time.Duration.ofDays(14)))).stream().findFirst().orElse(null);
    }

    /** Keeps which reply the client has read. An older one, or one this coach never wrote, changes nothing. */
    @Transactional
    public void markReplyRead(String clientEmail, UUID linkId, Instant repliedAt) {
        Timestamp read = Timestamp.from(repliedAt);
        jdbcTemplate.update("""
                UPDATE coach_clients cc SET reply_read_at = ?
                WHERE cc.id = ? AND cc.status = 'ACTIVE'
                  AND cc.client_user_id = (SELECT id FROM users WHERE email = ?)
                  AND (cc.reply_read_at IS NULL OR cc.reply_read_at < ?)
                  AND EXISTS (SELECT 1 FROM checkins c WHERE c.link_id = cc.id AND c.replied_at = ?)
                """, read, linkId, Emails.normalizeRequired(clientEmail), read, read);
    }

    /** Keeps which comments the client has read; one changed since then is not the one they read. */
    @Transactional
    public void markCommentsRead(String clientEmail, List<Instant> written) {
        String email = Emails.normalizeRequired(clientEmail);
        String at = written.stream().map(Instant::toString).collect(java.util.stream.Collectors.joining(",", "{", "}"));
        jdbcTemplate.update("""
                UPDATE workout_comments c SET read_at = c.updated_at FROM workouts w
                WHERE w.id = c.workout_id AND w.user_email = ? AND c.updated_at = ANY (CAST(? AS timestamptz[]))
                  AND c.read_at IS DISTINCT FROM c.updated_at
                """, email, at);
        jdbcTemplate.update("""
                UPDATE coach_day_comments d SET read_at = d.updated_at
                FROM coach_clients cc JOIN users u ON u.id = cc.client_user_id
                WHERE cc.id = d.coach_client_id AND u.email = ? AND d.updated_at = ANY (CAST(? AS timestamptz[]))
                  AND d.read_at IS DISTINCT FROM d.updated_at
                """, email, at);
    }

    /** The latest first: those of a workout for two weeks, those of a day while the app shows its week. */
    private List<CoachComment> recentComments(Link link, LocalDate week, Instant now) {
        return jdbcTemplate.query("""
                SELECT c.workout_id, NULL::date AS day, c.body, c.updated_at, c.read_at
                FROM workout_comments c JOIN workouts w ON w.id = c.workout_id
                WHERE c.coach_user_id = ? AND w.user_email = ? AND c.updated_at > ?
                UNION ALL
                SELECT NULL, d.day, d.body, d.updated_at, d.read_at FROM coach_day_comments d
                WHERE d.coach_client_id = ? AND d.day >= ? AND d.day < ?
                ORDER BY updated_at DESC LIMIT 10
                """, (rs, n) -> new CoachComment(rs.getString("workout_id"), rs.getObject("day", LocalDate.class),
                rs.getString("body"), rs.getTimestamp("updated_at").toInstant(),
                rs.getTimestamp("read_at") != null && !rs.getTimestamp("read_at").before(rs.getTimestamp("updated_at"))),
                link.coachUserId(), link.clientEmail(), java.sql.Timestamp.from(now.minus(java.time.Duration.ofDays(14))),
                link.linkId(), week.minusWeeks(1), week.plusWeeks(1));
    }

    @Transactional
    public Checkin submit(String clientEmail, UUID linkId, CheckinRequest request, Instant now) {
        Link link = activeLink(clientEmail, linkId, now);
        LocalDate week = weekOf(now.atZone(java.time.ZoneId.of(link.followup().schedule().timeZone())).toLocalDate());
        Checkin sent = find(link, week);
        if (sent != null && sent.coachReply() != null) {
            throw new InvalidInputException("Tu entrenador ya ha respondido a este check-in.");
        }
        List<String> questions = sent == null
                ? questionsFor(link, week)
                : sent.answers().stream().map(Answer::question).toList();
        List<String> given = request.answers() == null ? List.of() : request.answers();
        if (given.size() > questions.size()) {
            throw new InvalidInputException("Hay más respuestas que preguntas.");
        }
        List<Answer> answers = new ArrayList<>();
        for (int i = 0; i < questions.size(); i++) {
            String answer = i < given.size() && given.get(i) != null ? given.get(i).strip() : "";
            answers.add(new Answer(questions.get(i), answer));
        }
        Double weightAvg = link.body() ? jdbcTemplate.queryForObject("""
                SELECT ROUND(AVG(weight)::numeric, 2) FROM weight_entries
                WHERE user_email = ? AND date BETWEEN ? AND ?
                """, Double.class, link.clientEmail(), week, week.plusDays(6)) : null;
        String notes = request.notes() == null || request.notes().isBlank() ? null : request.notes().strip();
        List<String> metrics = scoreKeys(link, sent);
        Integer training = metrics.contains("trainingAdherence") ? request.trainingAdherence() : null;
        Integer diet = metrics.contains("dietAdherence") ? request.dietAdherence() : null;
        if ((metrics.contains("trainingAdherence") && training == null)
                || (metrics.contains("dietAdherence") && diet == null)) {
            throw new InvalidInputException("Completa las valoraciones del servicio acordado.");
        }
        int updated = jdbcTemplate.update("""
                INSERT INTO checkins (link_id, client_user_id, coach_user_id, week_start, weight_avg, energy, sleep,
                    training_adherence, diet_adherence, answers, notes, submission_status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?)
                ON CONFLICT (link_id, week_start) DO UPDATE SET weight_avg = EXCLUDED.weight_avg,
                    energy = EXCLUDED.energy, sleep = EXCLUDED.sleep,
                    training_adherence = EXCLUDED.training_adherence, diet_adherence = EXCLUDED.diet_adherence,
                    answers = EXCLUDED.answers, notes = EXCLUDED.notes, submission_status = EXCLUDED.submission_status, updated_at = NOW()
                WHERE checkins.coach_reply IS NULL
                """, linkId, link.clientUserId(), link.coachUserId(), week, weightAvg, request.energy(),
                request.sleep(), training, diet,
                JSON.writeValueAsString(answers), notes, request.submissionStatus() == null ? "FINAL" : request.submissionStatus());
        if (updated == 0) throw new InvalidInputException("Tu entrenador ya ha respondido a este check-in.");
        return find(link, week);
    }

    @Transactional
    public Checkin addUpdate(String clientEmail, UUID linkId, UUID checkinId, UpdateRequest request, Instant now) {
        Link link = activeLink(clientEmail, linkId, now);
        List<Checkin> result = jdbcTemplate.query("""
                UPDATE checkins c SET updates = c.updates || CAST(? AS jsonb), updated_at = clock_timestamp(),
                    submission_status = CASE WHEN ? THEN 'FINAL' ELSE submission_status END
                WHERE c.id = ? AND c.link_id = ? AND c.client_user_id = ? AND c.updated_at = ?
                  AND jsonb_array_length(c.updates) < 49
                RETURNING %s
                """.formatted(COLUMNS), checkin(true), JSON.writeValueAsString(List.of(new Update("CLIENT", request.body().strip(), now))),
                request.finalReview(), checkinId, linkId, link.clientUserId(), Timestamp.from(request.expectedUpdatedAt()));
        if (result.isEmpty()) throw new OptimisticLockingFailureException("La revisión ha cambiado o alcanzó su límite de actualizaciones. Recárgala antes de continuar.");
        return result.getFirst();
    }

    /** What the client sent this coach and what the coach replied, newest first. Kept after the link ends. */
    @Transactional(readOnly = true)
    public List<Checkin> history(String clientEmail, UUID linkId) {
        return jdbcTemplate.query("""
                SELECT %s FROM checkins c
                WHERE c.link_id = ? AND c.client_user_id = (SELECT id FROM users WHERE email = ?)
                ORDER BY c.week_start DESC LIMIT ?
                """.formatted(COLUMNS), checkin(true), linkId, Emails.normalizeRequired(clientEmail), HISTORY_WEEKS);
    }

    // ---- GDPR export ----

    /**
     * Everything the user sent as a client, plus what clients sent them as a coach. The coach side follows the
     * same rules as the coach's screen: only links still active, and the weight only with the body consent.
     */
    @Transactional(readOnly = true)
    public List<CheckinExport> exportFor(UUID userId) {
        return jdbcTemplate.query("""
                SELECT %s, CASE WHEN c.client_user_id = ? THEN 'CLIENT' ELSE 'COACH' END AS role,
                       (c.client_user_id = ? OR cc.can_view_body) AS show_weight,
                       COALESCE(cp.name, u.name) AS name, u.email, CASE WHEN cp.id IS NULL THEN u.picture ELSE cp.picture END AS picture,
                       CASE WHEN c.client_user_id = ? AND c.replied_at IS NOT NULL
                            THEN COALESCE(cc.reply_read_at >= c.replied_at, false) END AS reply_read
                FROM checkins c
                LEFT JOIN coach_clients cc ON cc.id = c.link_id
                LEFT JOIN users u ON u.id = CASE WHEN c.client_user_id = ? THEN c.coach_user_id
                                                 ELSE c.client_user_id END
                LEFT JOIN coach_public_profiles cp ON cp.id = u.id AND cp.id = c.coach_user_id
                WHERE c.client_user_id = ? OR (c.coach_user_id = ? AND cc.status = 'ACTIVE')
                ORDER BY c.week_start, c.created_at
                """.formatted(COLUMNS),
                (rs, n) -> new CheckinExport(rs.getString("role"),
                        rs.getString("email") == null ? null
                                : new Person(rs.getString("name"), rs.getString("email"), rs.getString("picture")),
                        checkin(rs.getBoolean("show_weight")).mapRow(rs, n),
                        rs.getObject("reply_read", Boolean.class)),
                userId, userId, userId, userId, userId, userId);
    }

    // ---- Helpers ----

    private record Link(UUID linkId, UUID coachUserId, UUID clientUserId, String clientEmail, boolean body, Person coach,
                        com.ascension.dto.CoachScheduleDtos.Followup followup, Setup setup,
                        Instant replyReadAt) {
    }

    private Link activeLink(String clientEmail, UUID linkId, Instant now) {
        List<Link> found = jdbcTemplate.query("""
                SELECT %s, cc.id, cc.coach_user_id, cc.client_user_id, cu.email AS client_email, cc.can_view_body,
                       co.name, co.email, co.picture, cc.coaching_setup::text AS setup,
                       cc.reply_read_at
                FROM coach_clients cc
                JOIN users cu ON cu.id = cc.client_user_id
                JOIN coach_public_profiles co ON co.id = cc.coach_user_id
                WHERE cc.id = ? AND cc.status = 'ACTIVE' AND cu.email = ?
                """.formatted(CoachScheduleService.COLUMNS),
                (rs, n) -> new Link(rs.getObject("id", UUID.class), rs.getObject("coach_user_id", UUID.class),
                        rs.getObject("client_user_id", UUID.class), rs.getString("client_email"),
                        rs.getBoolean("can_view_body"),
                        new Person(rs.getString("name"), rs.getString("email"), rs.getString("picture")),
                        CoachScheduleService.read(rs, now),
                        rs.getString("setup") == null ? null : JSON.readValue(rs.getString("setup"), Setup.class),
                        instant(rs.getTimestamp("reply_read_at"))),
                linkId, Emails.normalizeRequired(clientEmail));
        if (found.isEmpty()) {
            throw new EntityNotFoundException("Entrenador no encontrado");
        }
        return found.get(0);
    }

    private Checkin find(Link link, LocalDate week) {
        return jdbcTemplate.query("""
                SELECT %s FROM checkins c WHERE c.link_id = ? AND c.week_start = ?
                """.formatted(COLUMNS), checkin(true), link.linkId(), week)
                .stream().findFirst().orElse(null);
    }

    private UUID requireCoachId(String coachEmail) {
        List<UUID> ids = jdbcTemplate.queryForList("""
                SELECT cp.user_id FROM coach_profiles cp JOIN users u ON u.id = cp.user_id WHERE u.email = ?
                """, UUID.class, Emails.normalizeRequired(coachEmail));
        if (ids.isEmpty()) {
            throw new SecurityException("User is not a coach");
        }
        return ids.get(0);
    }

    private Template templateOf(UUID coachId) {
        String stored = jdbcTemplate.query(
                "SELECT questions::text AS questions FROM checkin_templates WHERE coach_user_id = ?",
                (rs, n) -> rs.getString("questions"), coachId).stream().findFirst().orElse(null);
        return stored == null ? new Template(DEFAULT_QUESTIONS, false) : new Template(JSON.readValue(stored, QUESTIONS), true);
    }

    /** The usual questions, plus the closing ones when {@code week} is the last of the athlete's block. */
    private List<String> questionsFor(Link link, LocalDate week) {
        List<String> questions = questionsFor(link);
        boolean closing = Boolean.TRUE.equals(jdbcTemplate.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM coach_blocks WHERE link_id = ? AND start_week + (weeks - 1) * 7 = ?)
                """, Boolean.class, link.linkId(), week));
        if (!closing) return questions;
        List<String> all = new ArrayList<>(questions);
        for (String question : BLOCK_END_QUESTIONS) {
            if (all.size() < MAX_QUESTIONS && !all.contains(question)) all.add(question);
        }
        return all;
    }

    private List<String> questionsFor(Link link) {
        String custom = jdbcTemplate.queryForObject("SELECT checkin_questions::text FROM coach_clients WHERE id = ?", String.class, link.linkId());
        if (custom != null) return JSON.readValue(custom, QUESTIONS);
        Template template = templateOf(link.coachUserId());
        if (template.custom() || link.setup() == null || !link.setup().reviewed()) return template.questions();
        List<String> questions = new ArrayList<>(DEFAULT_QUESTIONS);
        if (link.setup().services().training()) questions.add("¿Qué sesión o ejercicio necesita un ajuste?");
        if (link.setup().services().training()) questions.add("¿Qué días y cuánto tiempo tendrás para entrenar la próxima semana?");
        if (link.setup().services().nutrition()) questions.add("¿Cómo han ido el hambre y la organización de las comidas?");
        return questions;
    }

    private List<String> scoreKeys(Link link, Checkin sent) {
        List<String> keys = new ArrayList<>(List.of("energy", "sleep"));
        boolean configured = link.setup() != null && link.setup().reviewed();
        if (sent != null ? sent.trainingAdherence() != null : configured && link.setup().services().training()) {
            keys.add("trainingAdherence");
        }
        if (sent != null ? sent.dietAdherence() != null : configured && link.setup().services().nutrition()) {
            keys.add("dietAdherence");
        }
        return keys;
    }

    static LocalDate weekOf(LocalDate day) {
        return day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }

    private static RowMapper<Checkin> checkin(boolean showWeight) {
        return (rs, n) -> {
            Number weight = (Number) rs.getObject("weight_avg");
            return new Checkin(rs.getObject("id", UUID.class), rs.getObject("link_id", UUID.class),
                    rs.getObject("week_start", LocalDate.class),
                    showWeight && weight != null ? weight.doubleValue() : null,
                    rs.getInt("energy"), rs.getInt("sleep"), rs.getObject("training_adherence", Integer.class),
                    rs.getObject("diet_adherence", Integer.class), JSON.readValue(rs.getString("answers"), ANSWERS),
                    rs.getString("notes"), rs.getString("coach_reply"), instant(rs.getTimestamp("replied_at")),
                    instant(rs.getTimestamp("created_at")), instant(rs.getTimestamp("updated_at")),
                    JSON.readValue(rs.getString("updates"), new TypeReference<List<Update>>() {}), rs.getString("submission_status"));
        };
    }

    private static Instant instant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }

}
