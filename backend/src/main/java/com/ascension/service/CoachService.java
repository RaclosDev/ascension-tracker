package com.ascension.service;

import com.ascension.util.Emails;
import com.ascension.dto.CoachDtos;
import com.ascension.dto.CoachDtos.AccessExport;
import com.ascension.dto.CoachDtos.AccessLogEntry;
import com.ascension.dto.CoachDtos.AssignmentExport;
import com.ascension.dto.CoachDtos.CommentExport;
import com.ascension.dto.CoachDtos.CoachClient;
import com.ascension.dto.CoachDtos.CoachingExport;
import com.ascension.dto.CoachDtos.CreatedInvitation;
import com.ascension.dto.CoachDtos.InvitationExport;
import com.ascension.dto.CoachDtos.InvitationPreview;
import com.ascension.dto.CoachDtos.InvitationProfile;
import com.ascension.dto.CoachDtos.InvitationRequest;
import com.ascension.dto.CoachDtos.LinkExport;
import com.ascension.dto.CoachDtos.MyCoach;
import com.ascension.dto.CoachDtos.PendingInvitation;
import com.ascension.dto.CoachDtos.Permissions;
import com.ascension.dto.CoachDtos.Person;
import com.ascension.exception.EntityNotFoundException;
import com.ascension.exception.InvalidInputException;
import com.ascension.model.RefreshToken;
import com.ascension.service.auth.EmailVerificationService;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Coach-client links: becoming a coach, inviting clients, the client's consent, and either side
 * ending the link. Links reference users by id so they follow an email change, and cascade away
 * with either account. Reading a client's data goes through {@link CoachAccessPolicy}, not here.
 */
@Service
public class CoachService {

    static final Duration INVITATION_TTL = Duration.ofDays(7);
    static final int MAX_OPEN_INVITATIONS = 20;
    private static final int ACCESS_LOG_DAYS = 90;
    private static final int ACCESS_LOG_LIMIT = 500;
    // 32 random bytes as unpadded base64url.
    private static final Pattern TOKEN_FORMAT = Pattern.compile("[A-Za-z0-9_-]{43}");

    private final JdbcTemplate jdbcTemplate;
    private final NutritionPlanService nutritionPlanService;
    private final CheckinService checkinService;
    private final CoachSubscriptionService subscriptionService;
    private final UserIdLookup userIdLookup;
    private final CoachSetupService setupService;
    private final CoachDayCommentService dayCommentService;
    private final ProgramSchedule programSchedule;
    private final EmailVerificationService verification;
    private final SecureRandom random = new SecureRandom();

    public CoachService(JdbcTemplate jdbcTemplate, NutritionPlanService nutritionPlanService,
                        CheckinService checkinService, CoachSubscriptionService subscriptionService,
                        UserIdLookup userIdLookup, CoachSetupService setupService,
                        CoachDayCommentService dayCommentService, ProgramSchedule programSchedule,
                        EmailVerificationService verification) {
        this.jdbcTemplate = jdbcTemplate;
        this.nutritionPlanService = nutritionPlanService;
        this.checkinService = checkinService;
        this.subscriptionService = subscriptionService;
        this.userIdLookup = userIdLookup;
        this.setupService = setupService;
        this.dayCommentService = dayCommentService;
        this.programSchedule = programSchedule;
        this.verification = verification;
    }

    // ---- Coach side ----

    @Transactional
    public void activateCoach(String coachEmail) {
        verification.requireVerified(coachEmail);
        jdbcTemplate.update("""
                INSERT INTO coach_profiles (user_id)
                SELECT id FROM users WHERE email = ?
                ON CONFLICT (user_id) DO NOTHING
                """, Emails.normalizeRequired(coachEmail));
        subscriptionService.startTrial(requireCoachId(coachEmail));
    }

    public com.ascension.dto.CoachSubscriptionDtos.Billing billing(String coachEmail) {
        requireCoachId(coachEmail);
        return subscriptionService.billing();
    }

    public com.ascension.dto.CoachSubscriptionDtos.Subscription subscription(String coachEmail) {
        return subscriptionService.summary(requireCoachId(coachEmail));
    }

    public boolean isCoach(String email) {
        Integer count = jdbcTemplate.queryForObject("""
                SELECT COUNT(*) FROM coach_profiles cp JOIN users u ON u.id = cp.user_id
                WHERE u.email = ?
                """, Integer.class, Emails.normalizeRequired(email));
        return count != null && count > 0;
    }

    /** {@code request} may be null: a bare link that asks for nothing and knows nothing about the client. */
    @Transactional
    public CreatedInvitation createInvitation(String coachEmail, InvitationRequest request) {
        verification.requireVerified(coachEmail);
        UUID coachId = requireCoachId(coachEmail);
        // Serialises invitation creation per coach so the limits below hold under concurrency.
        jdbcTemplate.queryForObject("SELECT user_id FROM coach_profiles WHERE user_id = ? FOR UPDATE",
                UUID.class, coachId);
        Integer open = jdbcTemplate.queryForObject("""
                SELECT COUNT(*) FROM coach_invitations
                WHERE coach_user_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
                """, Integer.class, coachId);
        if (open != null && open >= MAX_OPEN_INVITATIONS) {
            throw new InvalidInputException("Tienes demasiadas invitaciones pendientes. Revoca alguna antes de crear otra.");
        }
        int maxClients = subscriptionService.maxClients(coachId);
        if (activeClientCount(coachId) >= maxClients) {
            throw new InvalidInputException("Tu plan admite " + maxClients
                    + (maxClients == 1 ? " atleta activo" : " atletas activos")
                    + ". Cambia de plan o termina la relación con algún atleta para invitar a otro.");
        }
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expiresAt = Instant.now().plus(INVITATION_TTL);
        String clientName = request == null || request.clientName() == null || request.clientName().isBlank()
                ? null : request.clientName().strip();
        Permissions asks = request == null || request.permissions() == null
                ? new Permissions(false, false, false, false, false) : request.permissions();
        InvitationProfile profile = request == null || request.profile() == null || request.profile().isEmpty()
                ? null : request.profile();
        UUID id = jdbcTemplate.queryForObject("""
                INSERT INTO coach_invitations (coach_user_id, token_hash, expires_at, client_name,
                                               asks_training, asks_nutrition, asks_body,
                                               asks_edit_training, asks_edit_nutrition,
                                               prefill_sex, prefill_age, prefill_height_cm, prefill_start_weight,
                                               prefill_goal_weight, prefill_activity_factor, prefill_app_modules, coaching_setup)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb) RETURNING id
                """, UUID.class, coachId, RefreshToken.hashToken(token), Timestamp.from(expiresAt), clientName,
                asks.training(), asks.nutrition(), asks.body(), asks.grantsEdit(), asks.grantsEditNutrition(),
                profile == null ? null : profile.sex(), profile == null ? null : profile.age(),
                profile == null ? null : profile.heightCm(), profile == null ? null : profile.startWeight(),
                profile == null ? null : profile.goalWeight(), profile == null ? null : profile.activityFactor(),
                profile == null ? null : profile.appModules(), setupService.encode(request == null ? null : request.setup()));
        jdbcTemplate.update("""
                UPDATE coach_invitations i SET review_day = p.default_review_day,
                    review_time = p.default_review_time, review_zone = p.default_review_zone
                FROM coach_profiles p WHERE i.id = ? AND p.user_id = i.coach_user_id
                """, id);
        if (request != null && request.reviewDay() != null)
            jdbcTemplate.update("UPDATE coach_invitations SET review_day = ? WHERE id = ?", request.reviewDay(), id);
        return new CreatedInvitation(id, token, expiresAt);
    }

    public List<PendingInvitation> listInvitations(String coachEmail) {
        UUID coachId = requireCoachId(coachEmail);
        return jdbcTemplate.query("""
                SELECT id, created_at, expires_at, client_name, asks_training, asks_nutrition, asks_body,
                       asks_edit_training, asks_edit_nutrition,
                       (prefill_sex IS NOT NULL OR prefill_age IS NOT NULL OR prefill_height_cm IS NOT NULL
                        OR prefill_start_weight IS NOT NULL OR prefill_goal_weight IS NOT NULL
                        OR prefill_activity_factor IS NOT NULL OR prefill_app_modules IS NOT NULL) AS prefilled
                FROM coach_invitations
                WHERE coach_user_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
                ORDER BY created_at DESC
                """,
                (rs, n) -> new PendingInvitation(rs.getObject("id", UUID.class), rs.getString("client_name"),
                        asks(rs), rs.getBoolean("prefilled"), instant(rs, "created_at"), instant(rs, "expires_at")),
                coachId);
    }

    /**
     * A new link for a pending invitation, for when the first one was lost. Only the hash of a link is kept,
     * so the old one cannot be shown again: it stops working and the invitation keeps its data and requests.
     */
    @Transactional
    public CreatedInvitation renewInvitation(String coachEmail, UUID invitationId) {
        UUID coachId = requireCoachId(coachEmail);
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expiresAt = Instant.now().plus(INVITATION_TTL);
        int updated = jdbcTemplate.update("""
                UPDATE coach_invitations SET token_hash = ?, expires_at = ?
                WHERE id = ? AND coach_user_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
                """, RefreshToken.hashToken(token), Timestamp.from(expiresAt), invitationId, coachId);
        if (updated == 0) {
            throw new EntityNotFoundException("Invitación no encontrada");
        }
        return new CreatedInvitation(invitationId, token, expiresAt);
    }

    @Transactional
    public void revokeInvitation(String coachEmail, UUID invitationId) {
        UUID coachId = requireCoachId(coachEmail);
        int updated = jdbcTemplate.update("""
                UPDATE coach_invitations SET revoked_at = NOW(), """ + CLEAR_PREFILL + """
                 WHERE id = ? AND coach_user_id = ? AND accepted_at IS NULL AND revoked_at IS NULL
                """, invitationId, coachId);
        if (updated == 0) {
            throw new EntityNotFoundException("Invitación no encontrada");
        }
    }

    public List<CoachClient> listClients(String coachEmail) {
        return findClients(coachEmail, null);
    }

    /** The coach's former athletes, latest first; someone who came back appears only as current. */
    @Transactional(readOnly = true)
    public List<CoachDtos.FormerClient> listFormerClients(String coachEmail) {
        UUID coachId = requireCoachId(coachEmail);
        return jdbcTemplate.query("""
                SELECT * FROM (
                    SELECT DISTINCT ON (cc.client_user_id) cc.id, cc.created_at, cc.ended_at, u.name, u.email, u.picture
                    FROM coach_clients cc JOIN users u ON u.id = cc.client_user_id
                    WHERE cc.coach_user_id = ? AND cc.status = 'ENDED'
                      AND NOT EXISTS (SELECT 1 FROM coach_clients a WHERE a.coach_user_id = cc.coach_user_id
                                      AND a.client_user_id = cc.client_user_id AND a.status = 'ACTIVE')
                    ORDER BY cc.client_user_id, cc.ended_at DESC NULLS LAST
                ) last_link ORDER BY ended_at DESC NULLS LAST LIMIT 200
                """, (rs, n) -> new CoachDtos.FormerClient(rs.getObject("id", UUID.class), person(rs),
                        instant(rs, "created_at"), instant(rs, "ended_at")), coachId);
    }

    public CoachClient client(String coachEmail, UUID linkId) {
        return findClients(coachEmail, linkId).stream().findFirst()
                .orElseThrow(() -> new EntityNotFoundException("Atleta no encontrado"));
    }

    private List<CoachClient> findClients(String coachEmail, UUID linkId) {
        UUID coachId = requireCoachId(coachEmail);
        return jdbcTemplate.query("""
                SELECT %s, cc.id, cc.created_at, cc.coaching_setup, cc.coach_notes, cc.can_view_training, cc.can_view_nutrition, cc.can_view_body, cc.can_edit_training, cc.can_edit_nutrition,
                       u.name, u.email, u.picture
                FROM coach_clients cc JOIN users u ON u.id = cc.client_user_id
                WHERE cc.coach_user_id = ? AND cc.status = 'ACTIVE'
                  AND (?::uuid IS NULL OR cc.id = ?)
                ORDER BY LOWER(COALESCE(u.name, u.email))
                """.formatted(CoachScheduleService.COLUMNS),
                (rs, n) -> new CoachClient(rs.getObject("id", UUID.class), person(rs),
                        permissions(rs), instant(rs, "created_at"), setupService.decode(rs.getString("coaching_setup")),
                        CoachScheduleService.read(rs, Instant.now()), setupService.decodeNotes(rs.getString("coach_notes"))),
                coachId, linkId, linkId);
    }

    @Transactional
    public void endLinkAsCoach(String coachEmail, UUID linkId) {
        int updated = jdbcTemplate.update("""
                UPDATE coach_clients SET status = 'ENDED', ended_at = NOW()
                WHERE id = ? AND status = 'ACTIVE'
                  AND coach_user_id = (SELECT id FROM users WHERE email = ?)
                """, linkId, Emails.normalizeRequired(coachEmail));
        if (updated == 0) {
            throw new EntityNotFoundException("Atleta no encontrado");
        }
        closeDependents(linkId);
    }

    /**
     * What a coach set through a link stops with it: the nutrition plan in force and the programs still
     * running. Otherwise the plan would keep blocking the next coach, and a program would keep prescribing
     * sessions the client no longer agreed to follow. Past days keep their program through its dates.
     */
    private void closeDependents(UUID linkId) {
        nutritionPlanService.endForLink(linkId);
        programSchedule.lock(linkId);
        List<UUID> running = jdbcTemplate.queryForList(
                "SELECT id FROM program_assignments WHERE coach_link_id = ? AND status = 'ACTIVE'", UUID.class, linkId);
        running.forEach(programSchedule::end);
    }

    // ---- Client side ----

    public InvitationPreview previewInvitation(String clientEmail, String token) {
        OpenInvitation invitation = findOpenInvitation(token, false);
        UUID clientId = requireUserId(clientEmail);
        if (invitation.coachUserId().equals(clientId)) {
            throw new InvalidInputException("No puedes aceptar tu propia invitación.");
        }
        Person coach = jdbcTemplate.queryForObject(
                "SELECT name, email, picture FROM coach_public_profiles WHERE id = ?",
                (rs, n) -> person(rs), invitation.coachUserId());
        String presentation = jdbcTemplate.queryForObject(
                "SELECT presentation FROM coach_profiles WHERE user_id = ?", String.class, invitation.coachUserId());
        boolean alreadyLinked = activeLinkExists(invitation.coachUserId(), clientId);
        return jdbcTemplate.queryForObject("""
                SELECT client_name, asks_training, asks_nutrition, asks_body, asks_edit_training,
                       asks_edit_nutrition, prefill_sex, prefill_age, prefill_height_cm, prefill_start_weight,
                       prefill_goal_weight, prefill_activity_factor, prefill_app_modules, coaching_setup,
                       review_day, review_time, review_zone
                FROM coach_invitations WHERE id = ?
                """, (rs, n) -> {
                    InvitationProfile profile = new InvitationProfile(rs.getString("prefill_sex"),
                            rs.getObject("prefill_age", Integer.class), rs.getObject("prefill_height_cm", Integer.class),
                            decimal(rs, "prefill_start_weight"),
                            decimal(rs, "prefill_goal_weight"),
                            decimal(rs, "prefill_activity_factor"), rs.getString("prefill_app_modules"));
                    return new InvitationPreview(coach, invitation.expiresAt(), alreadyLinked,
                            rs.getString("client_name"), asks(rs), profile.isEmpty() ? null : profile,
                            setupService.decode(rs.getString("coaching_setup")), presentation,
                            new com.ascension.dto.CoachScheduleDtos.Schedule(rs.getInt("review_day"),
                                    rs.getObject("review_time", java.time.LocalTime.class), rs.getString("review_zone"), false));
                }, invitation.id());
    }

    @Transactional
    public MyCoach acceptInvitation(String clientEmail, String token, Permissions permissions) {
        if (permissions == null || !permissions.any()) {
            throw new InvalidInputException("Elige al menos un área que tu entrenador pueda ver.");
        }
        verification.requireVerified(clientEmail);
        OpenInvitation invitation = findOpenInvitation(token, true);
        UUID clientId = requireUserId(clientEmail);
        if (invitation.coachUserId().equals(clientId)) {
            throw new InvalidInputException("No puedes aceptar tu propia invitación.");
        }
        if (activeLinkExists(invitation.coachUserId(), clientId)) {
            throw new InvalidInputException("Ya estás vinculado con este entrenador.");
        }
        // Two clients accepting different invitations of the same coach must not both pass the limit check:
        // serialise on the coach (same lock as createInvitation) before counting.
        jdbcTemplate.queryForObject("SELECT user_id FROM coach_profiles WHERE user_id = ? FOR UPDATE",
                UUID.class, invitation.coachUserId());
        if (activeClientCount(invitation.coachUserId()) >= subscriptionService.maxClients(invitation.coachUserId())) {
            throw new InvalidInputException("Este entrenador no admite más atletas ahora mismo.");
        }
        UUID linkId;
        try {
            linkId = jdbcTemplate.queryForObject("""
                    INSERT INTO coach_clients (coach_user_id, client_user_id, status,
                                               can_view_training, can_view_nutrition, can_view_body,
                                               can_edit_training, can_edit_nutrition)
                    VALUES (?, ?, 'ACTIVE', ?, ?, ?, ?, ?) RETURNING id
                    """, UUID.class, invitation.coachUserId(), clientId,
                    permissions.training(), permissions.nutrition(), permissions.body(), permissions.grantsEdit(),
                    permissions.grantsEditNutrition());
        } catch (DuplicateKeyException e) {
            throw new InvalidInputException("Ya estás vinculado con este entrenador.");
        }
        jdbcTemplate.update("""
                UPDATE coach_clients SET coaching_setup = CASE
                        -- The goal weight the coach typed in the invitation stays as the agreed one, even
                        -- when the athlete already had an account and keeps their own settings.
                        WHEN i.coaching_setup IS NOT NULL AND i.prefill_goal_weight BETWEEN 20 AND 400
                             AND i.coaching_setup ->> 'goalWeight' IS NULL
                        THEN jsonb_set(i.coaching_setup, '{goalWeight}', to_jsonb(i.prefill_goal_weight))
                        ELSE i.coaching_setup END,
                    setup_updated_at = NOW(),
                    setup_started_at = CASE WHEN i.coaching_setup IS NOT NULL THEN NOW() END,
                    review_day = i.review_day, review_time = i.review_time, review_zone = i.review_zone
                FROM coach_invitations i WHERE coach_clients.id = ? AND i.id = ?
                """, linkId, invitation.id());
        Double goalStart = setupService.startOfNewGoal(linkId, setupService.agreedGoal(linkId).weight());
        jdbcTemplate.update("""
                UPDATE coach_clients SET coaching_setup = jsonb_set(coaching_setup, '{goalStart}',
                    COALESCE(to_jsonb(CAST(? AS double precision)), 'null'::jsonb))
                WHERE id = ?
                """, goalStart, linkId);
        jdbcTemplate.update("UPDATE coach_invitations SET accepted_at = NOW(), accepted_by = ?, " + CLEAR_PREFILL
                + " WHERE id = ?", clientId, invitation.id());
        return listMyCoaches(clientEmail).stream()
                .filter(c -> c.linkId().equals(linkId))
                .findFirst()
                .orElseThrow();
    }

    public List<MyCoach> listMyCoaches(String clientEmail) {
        return jdbcTemplate.query("""
                SELECT %s, cc.id, cc.created_at, cc.can_view_training, cc.can_view_nutrition, cc.can_view_body, cc.can_edit_training, cc.can_edit_nutrition,
                       co.name, co.email, co.picture, co.presentation, cc.coaching_setup,
                       EXISTS (SELECT 1 FROM coach_powerlifting_profiles p WHERE p.link_id = cc.id AND p.content ->> 'enabled' = 'true') AS powerlifting_enabled
                FROM coach_clients cc
                JOIN users cu ON cu.id = cc.client_user_id
                JOIN coach_public_profiles co ON co.id = cc.coach_user_id
                WHERE cu.email = ? AND cc.status = 'ACTIVE'
                ORDER BY cc.created_at
                """.formatted(CoachScheduleService.COLUMNS),
                (rs, n) -> new MyCoach(rs.getObject("id", UUID.class), person(rs),
                        permissions(rs), instant(rs, "created_at"), CoachScheduleService.read(rs, Instant.now()), rs.getString("presentation"),
                        setupService.decode(rs.getString("coaching_setup")), rs.getBoolean("powerlifting_enabled")),
                Emails.normalizeRequired(clientEmail));
    }

    @Transactional
    public void updatePermissions(String clientEmail, UUID linkId, Permissions permissions) {
        if (permissions == null || !permissions.any()) {
            throw new InvalidInputException("Deja al menos un área visible o termina la relación con el entrenador.");
        }
        int updated = jdbcTemplate.update("""
                UPDATE coach_clients
                SET can_view_training = ?, can_view_nutrition = ?, can_view_body = ?, can_edit_training = ?,
                    can_edit_nutrition = ?
                WHERE id = ? AND status = 'ACTIVE'
                  AND client_user_id = (SELECT id FROM users WHERE email = ?)
                """, permissions.training(), permissions.nutrition(), permissions.body(), permissions.grantsEdit(),
                permissions.grantsEditNutrition(), linkId, Emails.normalizeRequired(clientEmail));
        if (updated == 0) {
            throw new EntityNotFoundException("Entrenador no encontrado");
        }
    }

    @Transactional
    public void endLinkAsClient(String clientEmail, UUID linkId) {
        int updated = jdbcTemplate.update("""
                UPDATE coach_clients SET status = 'ENDED', ended_at = NOW()
                WHERE id = ? AND status = 'ACTIVE'
                  AND client_user_id = (SELECT id FROM users WHERE email = ?)
                """, linkId, Emails.normalizeRequired(clientEmail));
        if (updated == 0) {
            throw new EntityNotFoundException("Entrenador no encontrado");
        }
        closeDependents(linkId);
    }

    public List<AccessLogEntry> accessLog(String clientEmail) {
        return jdbcTemplate.query("""
                SELECT co.name, co.email, co.picture, l.action, l.access_date, l.last_at, l.hits
                FROM coach_access_log l
                JOIN users cu ON cu.id = l.client_user_id
                JOIN coach_public_profiles co ON co.id = l.coach_user_id
                WHERE cu.email = ? AND l.access_date >= CURRENT_DATE - ?
                ORDER BY l.access_date DESC, l.last_at DESC
                LIMIT ?
                """,
                (rs, n) -> new AccessLogEntry(person(rs), rs.getString("action"),
                        rs.getObject("access_date", LocalDate.class), instant(rs, "last_at"), rs.getInt("hits")),
                Emails.normalizeRequired(clientEmail), ACCESS_LOG_DAYS, ACCESS_LOG_LIMIT);
    }

    // ---- GDPR export ----

    /** Everything coach mode keeps about this user, as coach and as client. Null when there is nothing. */
    @Transactional(readOnly = true)
    public CoachingExport exportFor(String email) {
        UUID userId = userIdLookup.find(email).orElse(null);
        if (userId == null) {
            return null;
        }
        List<Instant> coachSince = jdbcTemplate.query(
                "SELECT created_at FROM coach_profiles WHERE user_id = ?",
                (rs, n) -> instant(rs, "created_at"), userId);
        List<LinkExport> asClient = exportLinks("client_user_id", "coach_user_id", userId);
        List<LinkExport> asCoach = exportLinks("coach_user_id", "client_user_id", userId);
        List<InvitationExport> invitations = jdbcTemplate.query("""
                SELECT id, created_at, expires_at, accepted_at, revoked_at FROM coach_invitations
                WHERE coach_user_id = ? ORDER BY created_at
                """,
                (rs, n) -> new InvitationExport(rs.getObject("id", UUID.class), instant(rs, "created_at"),
                        instant(rs, "expires_at"), instant(rs, "accepted_at"), instant(rs, "revoked_at")),
                userId);
        List<AccessExport> accessesToMyData = exportAccesses("client_user_id", "coach_user_id", userId);
        List<AccessExport> myAccessesAsCoach = exportAccesses("coach_user_id", "client_user_id", userId);
        List<AssignmentExport> assignments = jdbcTemplate.query("""
                SELECT a.id, CASE WHEN a.client_user_id = ? THEN 'CLIENT' ELSE 'COACH' END AS role,
                       a.program_id, p.name AS program_name, a.start_date, a.status, a.created_at, a.ended_at,
                       COALESCE(cp.name, u.name) AS name, u.email, CASE WHEN cp.id IS NULL THEN u.picture ELSE cp.picture END AS picture
                FROM program_assignments a
                JOIN programs p ON p.id = a.program_id
                LEFT JOIN users u ON u.id = CASE WHEN a.client_user_id = ? THEN a.coach_user_id
                                                 ELSE a.client_user_id END
                LEFT JOIN coach_public_profiles cp ON cp.id = u.id AND cp.id = a.coach_user_id
                WHERE a.client_user_id = ? OR a.coach_user_id = ?
                ORDER BY a.created_at
                """,
                (rs, n) -> new AssignmentExport(rs.getObject("id", UUID.class), rs.getString("role"),
                        rs.getString("email") == null ? null : person(rs), rs.getObject("program_id", UUID.class),
                        rs.getString("program_name"), rs.getObject("start_date", LocalDate.class),
                        rs.getString("status"), instant(rs, "created_at"), instant(rs, "ended_at")),
                userId, userId, userId, userId);
        List<CommentExport> comments = jdbcTemplate.query("""
                SELECT c.id, CASE WHEN c.coach_user_id = ? THEN 'COACH' ELSE 'CLIENT' END AS role,
                       c.workout_id, c.body, c.created_at, c.updated_at,
                       CASE WHEN c.coach_user_id <> ? THEN c.reply END AS reply,
                       CASE WHEN c.coach_user_id <> ? THEN c.replied_at END AS replied_at,
                       CASE WHEN c.coach_user_id <> ? THEN c.read_at IS NOT NULL AND c.read_at >= c.updated_at END AS read,
                       COALESCE(cp.name, u.name) AS name, u.email, CASE WHEN cp.id IS NULL THEN u.picture ELSE cp.picture END AS picture
                FROM workout_comments c
                JOIN workouts w ON w.id = c.workout_id
                JOIN users u ON u.email = CASE WHEN c.coach_user_id = ? THEN w.user_email
                                               ELSE (SELECT email FROM users WHERE id = c.coach_user_id) END
                LEFT JOIN coach_public_profiles cp ON cp.id = u.id AND cp.id = c.coach_user_id
                WHERE c.coach_user_id = ? OR w.user_email = (SELECT email FROM users WHERE id = ?)
                ORDER BY c.created_at
                """,
                (rs, n) -> new CommentExport(rs.getObject("id", UUID.class), rs.getString("role"), person(rs),
                        rs.getString("workout_id"), rs.getString("body"), instant(rs, "created_at"),
                        instant(rs, "updated_at"), rs.getObject("read", Boolean.class), rs.getString("reply"),
                        instant(rs, "replied_at")),
                userId, userId, userId, userId, userId, userId, userId);
        var dayComments = dayCommentService.exportFor(userId);
        var nutritionPlans = nutritionPlanService.exportFor(userId);
        var checkins = checkinService.exportFor(userId);
        var subscription = subscriptionService.exportFor(userId);
        if (coachSince.isEmpty() && subscription == null && asClient.isEmpty() && asCoach.isEmpty() && invitations.isEmpty()
                && accessesToMyData.isEmpty() && myAccessesAsCoach.isEmpty() && assignments.isEmpty()
                && comments.isEmpty() && dayComments.isEmpty() && nutritionPlans.isEmpty() && checkins.isEmpty()) {
            return null;
        }
        return new CoachingExport(coachSince.isEmpty() ? null : coachSince.get(0), subscription, asClient, asCoach,
                invitations, accessesToMyData, myAccessesAsCoach, assignments, comments, dayComments, nutritionPlans, checkins);
    }

    // Column names come from the two callers above, never from input.
    private List<LinkExport> exportLinks(String selfColumn, String otherColumn, UUID userId) {
        return jdbcTemplate.query("""
                SELECT %s, cc.id, cc.status, cc.created_at, cc.ended_at, cc.coaching_setup,
                       cc.can_view_training, cc.can_view_nutrition, cc.can_view_body, cc.can_edit_training, cc.can_edit_nutrition,
                       u.name, u.email, u.picture
                FROM coach_clients cc JOIN %s u ON u.id = cc.%s
                WHERE cc.%s = ? ORDER BY cc.created_at
                """.formatted(CoachScheduleService.COLUMNS, identityTable(otherColumn), otherColumn, selfColumn),
                (rs, n) -> new LinkExport(rs.getObject("id", UUID.class), person(rs), rs.getString("status"),
                        permissions(rs), instant(rs, "created_at"), instant(rs, "ended_at"),
                        setupService.decode(rs.getString("coaching_setup")), CoachScheduleService.read(rs, Instant.now())),
                userId);
    }

    private static String identityTable(String otherColumn) {
        return "coach_user_id".equals(otherColumn) ? "coach_public_profiles" : "users";
    }

    private List<AccessExport> exportAccesses(String selfColumn, String otherColumn, UUID userId) {
        return jdbcTemplate.query("""
                SELECT u.name, u.email, u.picture, l.action, l.access_date, l.first_at, l.last_at, l.hits
                FROM coach_access_log l JOIN %s u ON u.id = l.%s
                WHERE l.%s = ? ORDER BY l.access_date, l.first_at
                """.formatted(identityTable(otherColumn), otherColumn, selfColumn),
                (rs, n) -> new AccessExport(person(rs), rs.getString("action"),
                        rs.getObject("access_date", LocalDate.class), instant(rs, "first_at"),
                        instant(rs, "last_at"), rs.getInt("hits")),
                userId);
    }

    /** Daily: the details a coach typed in for someone who never accepted do not outlive the invitation. */
    @Scheduled(cron = "0 40 3 * * *")
    @Transactional
    public void clearExpiredPrefill() {
        jdbcTemplate.update("UPDATE coach_invitations SET " + CLEAR_PREFILL + """
                 WHERE expires_at <= NOW() AND (client_name IS NOT NULL OR prefill_sex IS NOT NULL
                   OR prefill_age IS NOT NULL OR prefill_height_cm IS NOT NULL OR prefill_start_weight IS NOT NULL
                   OR prefill_goal_weight IS NOT NULL OR prefill_activity_factor IS NOT NULL
                   OR prefill_app_modules IS NOT NULL OR coaching_setup IS NOT NULL)
                """);
    }

    // ---- Helpers ----

    /** The client's details on an invitation, name included: once used or dead they are not kept. */
    private static final String CLEAR_PREFILL = "client_name = NULL, prefill_sex = NULL, prefill_age = NULL, "
            + "prefill_height_cm = NULL, prefill_start_weight = NULL, prefill_goal_weight = NULL, "
            + "prefill_activity_factor = NULL, prefill_app_modules = NULL, coaching_setup = NULL";

    private static Double decimal(ResultSet rs, String column) throws SQLException {
        java.math.BigDecimal value = rs.getBigDecimal(column);
        return value == null ? null : value.doubleValue();
    }

    private static Permissions asks(ResultSet rs) throws SQLException {
        return new Permissions(rs.getBoolean("asks_training"), rs.getBoolean("asks_nutrition"),
                rs.getBoolean("asks_body"), rs.getBoolean("asks_edit_training"),
                rs.getBoolean("asks_edit_nutrition"));
    }

    private record OpenInvitation(UUID id, UUID coachUserId, Instant expiresAt) {
    }

    /** Unknown, malformed, expired, revoked and used tokens all look the same: 404. */
    private OpenInvitation findOpenInvitation(String token, boolean lock) {
        if (token == null || !TOKEN_FORMAT.matcher(token).matches()) {
            throw new EntityNotFoundException("Invitación no válida o caducada");
        }
        List<OpenInvitation> found = jdbcTemplate.query("""
                SELECT i.id, i.coach_user_id, i.expires_at
                FROM coach_invitations i JOIN coach_profiles cp ON cp.user_id = i.coach_user_id
                WHERE i.token_hash = ? AND i.accepted_at IS NULL AND i.revoked_at IS NULL
                  AND i.expires_at > NOW()
                """ + (lock ? " FOR UPDATE OF i" : ""),
                (rs, n) -> new OpenInvitation(rs.getObject("id", UUID.class),
                        rs.getObject("coach_user_id", UUID.class), instant(rs, "expires_at")),
                RefreshToken.hashToken(token));
        if (found.isEmpty()) {
            throw new EntityNotFoundException("Invitación no válida o caducada");
        }
        return found.get(0);
    }

    UUID requireCoachId(String coachEmail) {
        List<UUID> ids = jdbcTemplate.queryForList("""
                SELECT cp.user_id FROM coach_profiles cp JOIN users u ON u.id = cp.user_id
                WHERE u.email = ?
                """, UUID.class, Emails.normalizeRequired(coachEmail));
        if (ids.isEmpty()) {
            throw new SecurityException("User is not a coach");
        }
        return ids.get(0);
    }

    private UUID requireUserId(String email) {
        return userIdLookup.require(email);
    }

    private boolean activeLinkExists(UUID coachId, UUID clientId) {
        Integer count = jdbcTemplate.queryForObject("""
                SELECT COUNT(*) FROM coach_clients
                WHERE coach_user_id = ? AND client_user_id = ? AND status = 'ACTIVE'
                """, Integer.class, coachId, clientId);
        return count != null && count > 0;
    }

    private int activeClientCount(UUID coachId) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM coach_clients WHERE coach_user_id = ? AND status = 'ACTIVE'",
                Integer.class, coachId);
        return count == null ? 0 : count;
    }


    private static Person person(ResultSet rs) throws SQLException {
        return new Person(rs.getString("name"), rs.getString("email"), rs.getString("picture"));
    }

    private static Permissions permissions(ResultSet rs) throws SQLException {
        return new Permissions(rs.getBoolean("can_view_training"), rs.getBoolean("can_view_nutrition"),
                rs.getBoolean("can_view_body"), rs.getBoolean("can_edit_training"),
                rs.getBoolean("can_edit_nutrition"));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp ts = rs.getTimestamp(column);
        return ts == null ? null : ts.toInstant();
    }
}
