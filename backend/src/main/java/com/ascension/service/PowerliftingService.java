package com.ascension.service;

import com.ascension.dto.PowerliftingDtos.*;
import com.ascension.exception.InvalidInputException;
import com.ascension.util.Emails;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PowerliftingService {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final RowMapper<Saved> MAPPER = (rs, n) -> new Saved(
            rs.getObject("link_id", UUID.class), JSON.readValue(rs.getString("content"), Profile.class),
            rs.getInt("version"), rs.getTimestamp("updated_at").toInstant());
    private final JdbcTemplate jdbc;
    private final CoachAccessPolicy access;

    @Transactional
    public Saved get(String email, UUID linkId) {
        access.require(email, linkId, CoachAccessPolicy.Action.VIEW_POWERLIFTING);
        return current(linkId);
    }

    @Transactional
    public Saved save(String email, UUID linkId, SaveRequest request) {
        // Serialize first creation as well as updates against the same relationship.
        jdbc.query("SELECT id FROM coach_clients WHERE id = ? FOR UPDATE", (rs, n) -> rs.getObject(1), linkId);
        access.require(email, linkId, CoachAccessPolicy.Action.EDIT_POWERLIFTING);
        Saved previous = current(linkId);
        if (previous.version() != request.expectedVersion()) {
            throw new OptimisticLockingFailureException("El perfil de powerlifting ha cambiado. Revisa la versión guardada antes de continuar.");
        }
        Profile profile = request.profile();
        if (profile.exerciseMappings() != null && profile.exerciseMappings().stream()
                .map(m -> List.of(m.exerciseId(), m.grip() == null ? "" : m.grip(), m.machine() == null ? "" : m.machine()))
                .distinct().count() != profile.exerciseMappings().size())
            throw new InvalidInputException("Cada variante debe tener una sola clasificación.");
        if (profile.marks().stream().map(Mark::id).distinct().count() != profile.marks().size()) {
            throw new InvalidInputException("Cada marca debe tener un identificador distinto.");
        }
        jdbc.update("""
                INSERT INTO coach_powerlifting_profiles (link_id, content, version)
                VALUES (?, CAST(? AS jsonb), 1)
                ON CONFLICT (link_id) DO UPDATE SET content = EXCLUDED.content,
                    version = coach_powerlifting_profiles.version + 1, updated_at = NOW()
                """, linkId, JSON.writeValueAsString(profile));
        return current(linkId);
    }

    /**
     * The athlete's own best mark per lift, from the powerlifting profile of each active coach who has
     * it turned on: the same figure the coach reads in «Marcas», so both sides speak of one record.
     */
    @Transactional(readOnly = true)
    public List<OwnMark> ownBestMarks(String email) {
        List<String> contents = jdbc.queryForList("""
                SELECT p.content::text FROM coach_powerlifting_profiles p JOIN coach_clients c ON c.id = p.link_id
                WHERE c.client_user_id = (SELECT id FROM users WHERE email = ?) AND c.status = 'ACTIVE'
                """, String.class, Emails.normalize(email));
        java.util.Map<Lift, Mark> best = new java.util.EnumMap<>(Lift.class);
        for (String content : contents) {
            Profile profile = JSON.readValue(content, Profile.class);
            if (!profile.enabled() || profile.marks() == null) continue;
            for (Mark mark : profile.marks()) {
                Mark kept = best.get(mark.lift());
                if (kept == null || mark.kg().compareTo(kept.kg()) > 0) best.put(mark.lift(), mark);
            }
        }
        return best.values().stream()
                .map(m -> new OwnMark(m.lift(), m.kg(), m.date(), m.context()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<Saved> exportFor(String email) {
        return jdbc.query("""
                SELECT p.* FROM coach_powerlifting_profiles p JOIN coach_clients c ON c.id = p.link_id
                JOIN users u ON u.id = c.coach_user_id OR u.id = c.client_user_id
                WHERE u.email = ? ORDER BY p.link_id
                """, MAPPER, Emails.normalize(email));
    }

    /**
     * Points the coach's exercise mappings from a merged exercise to its replacement. When a profile already
     * had the same variant mapped to the replacement, the duplicate is dropped so the profile stays valid.
     * Returns how many profiles changed.
     */
    @Transactional
    public int renameExercise(String coachEmail, String source, String target) {
        String needle = JSON.writeValueAsString(List.of(java.util.Map.of("exerciseId", source)));
        var rows = jdbc.query("""
                SELECT p.link_id, p.content::text AS content
                FROM coach_powerlifting_profiles p JOIN coach_clients c ON c.id = p.link_id
                WHERE c.coach_user_id = (SELECT id FROM users WHERE email = ?)
                  AND jsonb_typeof(p.content->'exerciseMappings') = 'array'
                  AND p.content->'exerciseMappings' @> CAST(? AS jsonb)
                FOR UPDATE OF p
                """, (rs, n) -> new Object[] {rs.getObject("link_id", UUID.class), rs.getString("content")},
                Emails.normalize(coachEmail), needle);
        for (Object[] row : rows) {
            tools.jackson.databind.node.ObjectNode content = (tools.jackson.databind.node.ObjectNode) JSON.readTree((String) row[1]);
            tools.jackson.databind.node.ArrayNode renamed = JSON.createArrayNode();
            java.util.Set<String> seen = new java.util.HashSet<>();
            for (tools.jackson.databind.JsonNode mapping : content.path("exerciseMappings")) {
                tools.jackson.databind.node.ObjectNode copy = ((tools.jackson.databind.node.ObjectNode) mapping).deepCopy();
                if (source.equals(copy.path("exerciseId").asString(""))) copy.put("exerciseId", target);
                String key = copy.path("exerciseId").asString("") + "|" + copy.path("grip").asString("")
                        + "|" + copy.path("machine").asString("");
                if (seen.add(key)) renamed.add(copy);
            }
            content.set("exerciseMappings", renamed);
            jdbc.update("""
                    UPDATE coach_powerlifting_profiles SET content = CAST(? AS jsonb),
                        version = version + 1, updated_at = NOW() WHERE link_id = ?
                    """, JSON.writeValueAsString(content), row[0]);
        }
        return rows.size();
    }

    private Saved current(UUID linkId) {
        return jdbc.query("SELECT * FROM coach_powerlifting_profiles WHERE link_id = ?", MAPPER, linkId)
                .stream().findFirst().orElseGet(() -> new Saved(linkId,
                        new Profile(false, Equipment.CLASSIC, "", new Maxes(null, null, null), List.of(), "", List.of()), 0, null));
    }
}
