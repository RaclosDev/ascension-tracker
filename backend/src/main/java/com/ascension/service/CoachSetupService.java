package com.ascension.service;

import com.ascension.dto.CoachSetupDtos.CoachNotes;
import com.ascension.dto.CoachSetupDtos.Setup;
import com.ascension.exception.EntityNotFoundException;
import com.ascension.util.Emails;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.util.UUID;

@Service
public class CoachSetupService {
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public CoachSetupService(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public Setup decode(String json) {
        return json == null ? null : mapper.readValue(json, Setup.class);
    }

    /** The goal weight the coach set for this athlete, if any, and where it counts from when it is not their own start. */
    public record AgreedGoal(Double weight, Double start) { }

    @Transactional(readOnly = true)
    public AgreedGoal agreedGoal(UUID linkId) {
        return jdbc.query("""
                SELECT CAST(coaching_setup ->> 'goalWeight' AS double precision) AS weight,
                       CAST(coaching_setup ->> 'goalStart' AS double precision) AS start
                FROM coach_clients WHERE id = ?
                """, (rs, i) -> new AgreedGoal(rs.getObject("weight", Double.class), rs.getObject("start", Double.class)),
                linkId).stream().findFirst().orElse(new AgreedGoal(null, null));
    }

    /** Where an agreed goal just set counts from: the current weight when it goes the other way, else nothing. */
    public Double startOfNewGoal(UUID linkId, Double goalWeight) {
        if (goalWeight == null) return null;
        return jdbc.query("""
                SELECT s.start_weight, (SELECT w.weight FROM weight_entries w WHERE w.user_email = u.email
                                        ORDER BY w.date DESC LIMIT 1) AS current_weight
                FROM coach_clients cc JOIN users u ON u.id = cc.client_user_id
                JOIN user_settings s ON s.user_email = u.email
                WHERE cc.id = ? AND cc.can_view_body
                """, (rs, i) -> {
                    Double current = rs.getObject("current_weight", Double.class);
                    return SettingsService.goalTurns(rs.getObject("start_weight", Double.class), current, goalWeight)
                            ? current : null;
                }, linkId).stream().filter(java.util.Objects::nonNull).findFirst().orElse(null);
    }

    public String encode(Setup setup) {
        return setup == null ? null : mapper.writeValueAsString(setup);
    }

    public CoachNotes decodeNotes(String json) {
        return json == null ? new CoachNotes(null, null) : mapper.readValue(json, CoachNotes.class);
    }

    /** Saves the coach's own notes about an athlete. Only the coach of an active link can write them. */
    @Transactional
    public CoachNotes saveNotes(String coachEmail, UUID linkId, CoachNotes notes) {
        String pinned = notes.pinnedNote() == null || notes.pinnedNote().isBlank() ? null : notes.pinnedNote().strip();
        CoachNotes clean = new CoachNotes(pinned, notes.avoidedExercises());
        int updated = jdbc.update("""
                UPDATE coach_clients SET coach_notes = ?::jsonb
                WHERE id = ? AND status = 'ACTIVE'
                  AND coach_user_id = (SELECT id FROM users WHERE email = ?)
                """, mapper.writeValueAsString(clean), linkId, Emails.normalizeRequired(coachEmail));
        if (updated == 0) throw new EntityNotFoundException("Atleta no encontrado");
        return clean;
    }

    @Transactional
    public Setup save(String coachEmail, UUID linkId, Setup sent) {
        AgreedGoal before = agreedGoal(linkId);
        Setup setup = sent.withGoalStart(java.util.Objects.equals(before.weight(), sent.goalWeight())
                ? before.start() : startOfNewGoal(linkId, sent.goalWeight()));
        int updated = jdbc.update("""
                UPDATE coach_clients SET coaching_setup = ?::jsonb, setup_updated_at = NOW(),
                    setup_started_at = COALESCE(setup_started_at, NOW()),
                    followup_started_at = CASE WHEN ? AND COALESCE(coaching_setup ->> 'reviewed', 'false') <> 'true'
                        THEN NOW() ELSE followup_started_at END
                WHERE id = ? AND status = 'ACTIVE'
                  AND coach_user_id = (SELECT id FROM users WHERE email = ?)
                """, encode(setup), setup.reviewed(), linkId, Emails.normalizeRequired(coachEmail));
        if (updated == 0) throw new EntityNotFoundException("Atleta no encontrado");
        return setup;
    }
}
