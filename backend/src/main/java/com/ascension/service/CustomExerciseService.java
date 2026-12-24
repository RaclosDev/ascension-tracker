package com.ascension.service;

import com.ascension.dto.CustomExerciseDTO;
import com.ascension.model.CustomExercise;
import com.ascension.repository.CustomExerciseRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CustomExerciseService {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String PLANS_IT =
            "content->'program'->'days' @> jsonb_build_array(jsonb_build_object('exercises', "
                    + "jsonb_build_array(jsonb_build_object('exerciseId', CAST(? AS text)))))";

    private final CustomExerciseRepository customExerciseRepository;
    private final UserDataQuotaService userDataQuotaService;
    private final JdbcTemplate jdbc;

    /** Weeks still to come and library templates that prescribe an exercise. */
    public record Uses(int weeks, int templates) { }

    @Transactional(readOnly = true)
    public List<CustomExerciseDTO> getCustomExercises(String userEmail) {
        return customExerciseRepository.findByUserEmail(userEmail).stream()
                .map(this::toCustomExerciseDTO)
                .collect(Collectors.toList());
    }

    /**
     * Somebody else's exercises the user was prescribed: only what is needed to read their own sessions. One
     * already deleted keeps the name their own programs were written with; its muscle went with it. Only an own
     * exercise has a UUID for an id, so the ones of the catalogue stay out.
     */
    @Transactional(readOnly = true)
    public List<CustomExerciseDTO> getGivenExercises(String userEmail) {
        return given("", "c.user_email <> ?", userEmail, userEmail);
    }

    /** The same for the coach who prescribed them: only what they gave this athlete, nothing of another coach's. */
    @Transactional(readOnly = true)
    public List<CustomExerciseDTO> getExercisesGivenBy(String coachEmail, String athleteEmail) {
        return given(" AND EXISTS (SELECT 1 FROM program_assignments a JOIN users o ON o.id = a.coach_user_id "
                + "WHERE a.program_id = p.id AND o.email = ?)", "c.user_email = ?", athleteEmail, coachEmail, coachEmail);
    }

    private List<CustomExerciseDTO> given(String programs, String owner, Object... args) {
        return jdbc.query("""
                SELECT g.id, COALESCE(c.name, g.name) AS name, c.muscle, c.equipment FROM (
                    SELECT e.exercise_id AS id, MAX(e.exercise_name) AS name
                    FROM program_exercises e JOIN program_days d ON d.id = e.program_day_id
                    JOIN programs p ON p.id = d.program_id JOIN users u ON u.id = p.owner_user_id
                    WHERE u.email = ? AND NOT p.is_library%s
                    GROUP BY e.exercise_id) g
                LEFT JOIN custom_exercises c ON c.id = g.id
                WHERE %s OR (c.id IS NULL AND g.name IS NOT NULL
                    AND g.id ~ '^(|reps-|s-|min-)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
                ORDER BY name
                """.formatted(programs, owner), (rs, n) -> CustomExerciseDTO.builder().id(rs.getString("id"))
                .name(rs.getString("name")).muscle(rs.getString("muscle")).equipment(rs.getString("equipment")).build(), args);
    }

    @Transactional
    public CustomExerciseDTO saveCustomExercise(String userEmail, CustomExerciseDTO dto) {
        userDataQuotaService.checkCustomExerciseQuota(userEmail, 1);
        CustomExercise ex = CustomExercise.builder()
                .id(prefix(dto.getMeasure()) + UUID.randomUUID())
                .name(dto.getName())
                .muscle(dto.getMuscle())
                .equipment(dto.getEquipment())
                .userEmail(userEmail)
                .build();
        ex = customExerciseRepository.save(ex);
        return toCustomExerciseDTO(ex);
    }

    @Transactional
    public CustomExerciseDTO updateCustomExercise(String userEmail, String id, CustomExerciseDTO dto) {
        CustomExercise ex = customExerciseRepository.findByUserEmailAndId(userEmail, id)
                .orElseThrow(() -> new com.ascension.exception.EntityNotFoundException("Custom exercise not found with id: " + id));
        if (!ex.getName().equals(dto.getName())) rename(id, dto.getName());
        ex.setName(dto.getName());
        ex.setMuscle(dto.getMuscle());
        ex.setEquipment(dto.getEquipment());
        ex = customExerciseRepository.save(ex);
        return toCustomExerciseDTO(ex);
    }

    /** The id travels with every prescription and every set logged, so it carries what they count. */
    static String prefix(String measure) {
        return switch (measure == null ? "" : measure) {
            case "REPS" -> "reps-";
            case "SECONDS" -> "s-";
            case "MINUTES" -> "min-";
            default -> "";
        };
    }

    private static final java.util.regex.Pattern ID =
            java.util.regex.Pattern.compile("(reps-|s-|min-|)[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}");

    /** What an own exercise counts, as its id says it; empty for one made before it was asked. */
    static String prefixOf(String id) {
        var matcher = ID.matcher(id == null ? "" : id);
        return matcher.matches() ? matcher.group(1) : "";
    }

    /**
     * The weeks still to come and the exercises to avoid of the athletes of this coach, from one exercise to the
     * one it was merged into. The weeks under way and past stay: they are read against what the athlete logged.
     */
    @Transactional
    public void replaceInPlans(String coachEmail, String source, String target, String targetName) {
        jdbc.query("SELECT w.link_id, w.week_start, w.content, w.published_content FROM coach_week_plans w "
                + "JOIN coach_clients c ON c.id = w.link_id JOIN users u ON u.id = c.coach_user_id "
                + "WHERE u.email = ? AND w.week_start > CURRENT_DATE AND (" + PLANS_IT + " OR "
                + PLANS_IT.replace("content->", "published_content->") + ")", rs -> {
            jdbc.update("""
                    UPDATE coach_week_plans SET content = CAST(? AS jsonb), published_content = CAST(? AS jsonb)
                    WHERE link_id = ? AND week_start = ?
                    """, replaced(rs.getString("content"), source, target, targetName),
                    replaced(rs.getString("published_content"), source, target, targetName),
                    rs.getObject("link_id", UUID.class), rs.getObject("week_start", LocalDate.class));
        }, coachEmail, source, source);
        jdbc.update("""
                UPDATE program_exercises SET exercise_id = ?, exercise_name = COALESCE(?, exercise_name)
                WHERE exercise_id = ? AND program_day_id IN (
                    SELECT d.id FROM coach_week_plans w JOIN coach_clients c ON c.id = w.link_id
                    JOIN users u ON u.id = c.coach_user_id JOIN program_assignments a ON a.id = w.assignment_id
                    JOIN program_days d ON d.program_id = a.program_id
                    WHERE u.email = ? AND w.week_start > CURRENT_DATE)
                """, target, targetName, source, coachEmail);
        jdbc.query("""
                SELECT c.id, c.coach_notes FROM coach_clients c JOIN users u ON u.id = c.coach_user_id
                WHERE u.email = ? AND c.coach_notes->'avoidedExercises'
                    @> jsonb_build_array(jsonb_build_object('exerciseId', CAST(? AS text)))
                """, rs -> {
            JsonNode notes = JSON.readTree(rs.getString("coach_notes"));
            tools.jackson.databind.node.ArrayNode avoided = JSON.createArrayNode();
            java.util.Set<String> seen = new java.util.HashSet<>();
            for (JsonNode one : notes.path("avoidedExercises")) {
                if (source.equals(one.path("exerciseId").asString(""))) {
                    ((ObjectNode) one).put("exerciseId", target);
                    if (targetName != null) ((ObjectNode) one).put("name", targetName);
                }
                if (seen.add(one.path("exerciseId").asString(""))) avoided.add(one);
            }
            ((ObjectNode) notes).set("avoidedExercises", avoided);
            jdbc.update("UPDATE coach_clients SET coach_notes = CAST(? AS jsonb) WHERE id = ?",
                    JSON.writeValueAsString(notes), rs.getObject("id", UUID.class));
        }, coachEmail, source);
    }

    /** What is already planned with it reads the new name too; the id belongs to one account only. */
    private void rename(String id, String name) {
        jdbc.update("UPDATE program_exercises SET exercise_name = ? WHERE exercise_id = ?", name, id);
        jdbc.query("SELECT link_id, week_start, content, published_content FROM coach_week_plans WHERE " + PLANS_IT, rs -> {
            jdbc.update("""
                    UPDATE coach_week_plans SET content = CAST(? AS jsonb), published_content = CAST(? AS jsonb)
                    WHERE link_id = ? AND week_start = ?
                    """, renamed(rs.getString("content"), id, name),
                    renamed(rs.getString("published_content"), id, name), rs.getObject("link_id", UUID.class),
                    rs.getObject("week_start", LocalDate.class));
        }, id);
    }

    private static String renamed(String plan, String id, String name) {
        return replaced(plan, id, id, name);
    }

    private static String replaced(String plan, String id, String to, String name) {
        if (plan == null) return null;
        JsonNode content = JSON.readTree(plan);
        for (JsonNode day : content.path("program").path("days"))
            for (JsonNode exercise : day.path("exercises"))
                if (id.equals(exercise.path("exerciseId").asString(""))) {
                    ((ObjectNode) exercise).put("exerciseId", to);
                    if (name != null) ((ObjectNode) exercise).put("exerciseName", name);
                }
        return JSON.writeValueAsString(content);
    }

    @Transactional(readOnly = true)
    public Uses uses(String userEmail, String id) {
        customExerciseRepository.findByUserEmailAndId(userEmail, id)
                .orElseThrow(() -> new com.ascension.exception.EntityNotFoundException("Ejercicio no encontrado"));
        Integer weeks = jdbc.queryForObject("SELECT COUNT(*) FROM coach_week_plans WHERE week_start >= "
                + "date_trunc('week', CURRENT_DATE)::date AND " + PLANS_IT, Integer.class, id);
        Integer templates = jdbc.queryForObject("""
                SELECT COUNT(DISTINCT p.id) FROM program_exercises e JOIN program_days d ON d.id = e.program_day_id
                JOIN programs p ON p.id = d.program_id WHERE e.exercise_id = ? AND p.is_library
                """, Integer.class, id);
        return new Uses(weeks == null ? 0 : weeks, templates == null ? 0 : templates);
    }

    @Transactional
    public void deleteCustomExercise(String userEmail, String id) {
        customExerciseRepository.deleteByUserEmailAndId(userEmail, id);
    }

    private CustomExerciseDTO toCustomExerciseDTO(CustomExercise ex) {
        return CustomExerciseDTO.builder()
                .id(ex.getId())
                .name(ex.getName())
                .muscle(ex.getMuscle())
                .equipment(ex.getEquipment())
                .userEmail(ex.getUserEmail())
                .build();
    }
}
