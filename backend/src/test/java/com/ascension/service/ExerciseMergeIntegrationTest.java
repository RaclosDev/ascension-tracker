package com.ascension.service;

import com.ascension.TestcontainersConfiguration;
import com.ascension.dto.CustomExerciseDTO;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class ExerciseMergeIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired CustomExerciseService custom;
    @Autowired WorkoutService workouts;
    @Autowired WorkoutPreferencesService preferences;

    @Test
    void failureUpdatingTemplatesRollsBackHistoryAndKeepsCustomSource() throws Exception {
        String email = user();
        String source = custom.saveCustomExercise(email, CustomExerciseDTO.builder().name("Rollback").muscle("pecho").equipment("barra").build()).getId();
        fixture(email, source);
        String template = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO workout_templates(id,user_email,name) VALUES (?,?,?)", template, email, "Rollback");
        jdbc.update("INSERT INTO workout_template_exercises(template_id,exercise_id,order_index) VALUES (?,?,0)", template, source);
        jdbc.execute("ALTER TABLE workout_template_exercises ADD CONSTRAINT reject_merge_test CHECK (exercise_id <> 'merge-rejected-target')");
        try {
            var response = mvc.perform(post("/api/workouts/exercises/{id}/merge", source)
                    .with(jwt().jwt(j -> j.subject(email).claim("email", email)))
                    .contentType("application/json").content("{\"targetExerciseId\":\"merge-rejected-target\"}"))
                    .andReturn().getResponse();
            assertThat(response.getStatus()).isGreaterThanOrEqualTo(400);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_exercises WHERE exercise_id=?", Integer.class, source)).isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT exercise_id FROM workout_template_exercises WHERE template_id=?", String.class, template)).isEqualTo(source);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM custom_exercises WHERE id=?", Integer.class, source)).isEqualTo(1);
        } finally {
            jdbc.execute("ALTER TABLE workout_template_exercises DROP CONSTRAINT reject_merge_test");
        }
    }

    @Test
    void cannotMergeIntoAnotherUsersCustomExercise() throws Exception {
        String email = user();
        String foreign = custom.saveCustomExercise(user(), CustomExerciseDTO.builder().name("Private").muscle("pecho").equipment("barra").build()).getId();
        fixture(email, "catalog-source");
        mvc.perform(post("/api/workouts/exercises/catalog-source/merge")
                .with(jwt().jwt(j -> j.subject(email).claim("email", email)))
                .contentType("application/json").content("{\"targetExerciseId\":\""+foreign+"\"}"))
                .andExpect(status().isNotFound());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_exercises e JOIN workouts w ON e.workout_id=w.id WHERE w.user_email=? AND e.exercise_id='catalog-source'", Integer.class, email)).isEqualTo(1);
    }

    @Test
    void mergesEveryWorkoutAndTemplateBeforeDeletingCustomSource() throws Exception {
        String email = user();
        String other = user();
        String source = custom.saveCustomExercise(email, CustomExerciseDTO.builder().name("Source").muscle("pecho").equipment("barra").build()).getId();
        for (int i = 0; i < 201; i++) fixture(email, source);
        fixture(other, source);
        String template = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO workout_templates(id,user_email,name) VALUES (?,?,?)", template, email, "Template");
        jdbc.update("INSERT INTO workout_template_exercises(template_id,exercise_id,order_index) VALUES (?,?,0)", template, source);

        var first = mvc.perform(post("/api/workouts/exercises/{id}/merge", source)
                .with(jwt().jwt(j -> j.subject(email).claim("email", email)))
                .header("Idempotency-Key", "merge-intent")
                .contentType("application/json").content("{\"targetExerciseId\":\"catalog-target\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var retry = mvc.perform(post("/api/workouts/exercises/{id}/merge", source)
                .with(jwt().jwt(j -> j.subject(email).claim("email", email)))
                .header("Idempotency-Key", "merge-intent")
                .contentType("application/json").content("{\"targetExerciseId\":\"catalog-target\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(retry).isEqualTo(first);

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_exercises e JOIN workouts w ON w.id=e.workout_id WHERE w.user_email=? AND e.exercise_id='catalog-target'", Integer.class, email)).isEqualTo(201);
        assertThat(jdbc.queryForObject("SELECT exercise_id FROM workout_template_exercises WHERE template_id=?", String.class, template)).isEqualTo("catalog-target");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM custom_exercises WHERE id=?", Integer.class, source)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_exercises e JOIN workouts w ON w.id=e.workout_id WHERE w.user_email=? AND e.exercise_id=?", Integer.class, other, source)).isEqualTo(1);
    }

    @Test
    void mergeAlsoRepointsOwnedProgramsAndPowerliftingMappings() throws Exception {
        String coach = user();
        String client = user();
        String source = custom.saveCustomExercise(coach, CustomExerciseDTO.builder().name("Old press").muscle("pecho").equipment("barra").build()).getId();
        String target = custom.saveCustomExercise(coach, CustomExerciseDTO.builder().name("New press").muscle("pecho").equipment("barra").build()).getId();
        UUID coachId = jdbc.queryForObject("SELECT id FROM users WHERE email=?", UUID.class, coach);
        UUID clientId = jdbc.queryForObject("SELECT id FROM users WHERE email=?", UUID.class, client);
        UUID program = UUID.randomUUID();
        UUID day = UUID.randomUUID();
        jdbc.update("INSERT INTO programs(id,owner_user_id,name,weeks) VALUES (?,?,?,4)", program, coachId, "Block");
        jdbc.update("INSERT INTO program_days(id,program_id,week,day_index,name) VALUES (?,?,1,1,'Day')", day, program);
        jdbc.update("INSERT INTO program_exercises(program_day_id,order_index,exercise_id,exercise_name,sets) VALUES (?,0,?,?,3)", day, source, "Old press");
        // Another coach's program that happens to use the same id must stay untouched.
        UUID foreignCoach = jdbc.queryForObject("SELECT id FROM users WHERE email=?", UUID.class, user());
        UUID foreignProgram = UUID.randomUUID();
        UUID foreignDay = UUID.randomUUID();
        jdbc.update("INSERT INTO programs(id,owner_user_id,name,weeks) VALUES (?,?,?,4)", foreignProgram, foreignCoach, "Other");
        jdbc.update("INSERT INTO program_days(id,program_id,week,day_index,name) VALUES (?,?,1,1,'Day')", foreignDay, foreignProgram);
        jdbc.update("INSERT INTO program_exercises(program_day_id,order_index,exercise_id,sets) VALUES (?,0,?,3)", foreignDay, source);

        UUID link = UUID.randomUUID();
        jdbc.update("INSERT INTO coach_clients(id,coach_user_id,client_user_id,status,can_view_training,can_view_nutrition,can_view_body) VALUES (?,?,?,'ACTIVE',true,true,true)", link, coachId, clientId);
        String mappings = "{\"exerciseMappings\":[{\"exerciseId\":\"" + source + "\",\"lift\":\"BENCH\",\"kind\":\"VARIATION\"},"
                + "{\"exerciseId\":\"" + target + "\",\"lift\":\"BENCH\",\"kind\":\"VARIATION\"},"
                + "{\"exerciseId\":\"" + source + "\",\"grip\":\"wide\",\"lift\":\"BENCH\",\"kind\":\"COMPETITION\"}]}";
        jdbc.update("INSERT INTO coach_powerlifting_profiles(link_id,content,version) VALUES (?,CAST(? AS jsonb),1)", link, mappings);

        mvc.perform(post("/api/workouts/exercises/{id}/merge", source)
                .with(jwt().jwt(j -> j.subject(coach).claim("email", coach)))
                .contentType("application/json").content("{\"targetExerciseId\":\"" + target + "\"}"))
                .andExpect(status().isOk());

        assertThat(jdbc.queryForObject("SELECT exercise_id FROM program_exercises WHERE program_day_id=?", String.class, day)).isEqualTo(target);
        assertThat(jdbc.queryForObject("SELECT exercise_name FROM program_exercises WHERE program_day_id=?", String.class, day)).isEqualTo("New press");
        assertThat(jdbc.queryForObject("SELECT exercise_id FROM program_exercises WHERE program_day_id=?", String.class, foreignDay)).isEqualTo(source);
        // The plain variant already mapped to the target collapses; the grip variant is kept under the target.
        assertThat(jdbc.queryForObject("SELECT jsonb_array_length(content->'exerciseMappings') FROM coach_powerlifting_profiles WHERE link_id=?", Integer.class, link)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM coach_powerlifting_profiles p, jsonb_array_elements(p.content->'exerciseMappings') m WHERE p.link_id=? AND m->>'exerciseId'=?", Integer.class, link, source)).isZero();
        assertThat(jdbc.queryForObject("SELECT version FROM coach_powerlifting_profiles WHERE link_id=?", Integer.class, link)).isEqualTo(2);
    }

    /** What is still to come follows the merge; what the athlete may have logged already is read as it was. */
    @Test
    void theCoachesWeeksToComeAndExercisesToAvoidFollowTheMerge() throws Exception {
        String coach = user();
        String client = user();
        String source = own(coach, "Old press");
        String target = own(coach, "New press");
        UUID link = link(coach, client);
        UUID other = link(user(), client);
        LocalDate monday = LocalDate.now().with(java.time.DayOfWeek.MONDAY);
        String plan = "{\"program\":{\"days\":[{\"exercises\":[{\"exerciseId\":\"" + source + "\",\"exerciseName\":\"Old press\",\"sets\":3}]}]}}";
        for (UUID each : List.of(link, other))
            for (int week : new int[]{-1, 0, 1})
                jdbc.update("INSERT INTO coach_week_plans(link_id,week_start,content,published_content) VALUES (?,?,CAST(? AS jsonb),CAST(? AS jsonb))", each, monday.plusWeeks(week), plan, plan);
        jdbc.update("UPDATE coach_clients SET coach_notes=CAST(? AS jsonb) WHERE id=?", "{\"pinnedNote\":\"Rodilla\",\"avoidedExercises\":["
                + "{\"exerciseId\":\"" + target + "\",\"reason\":\"Hombro\"},{\"exerciseId\":\"" + source + "\",\"name\":\"Old press\"},{\"exerciseId\":\"ex-1\"}]}", link);

        merge(coach, source, target).andExpect(status().isOk());

        for (String column : List.of("content", "published_content")) {
            String planned = "SELECT " + column + "->'program'->'days'->0->'exercises'->0->>'exerciseId' FROM coach_week_plans WHERE link_id=? ORDER BY week_start";
            assertThat(jdbc.queryForList(planned, String.class, link)).containsExactly(source, source, target);
            assertThat(jdbc.queryForList(planned, String.class, other)).containsExactly(source, source, source);
        }
        assertThat(jdbc.queryForObject("SELECT content->'program'->'days'->0->'exercises'->0->>'exerciseName' FROM coach_week_plans WHERE link_id=? AND week_start=?", String.class, link, monday.plusWeeks(1))).isEqualTo("New press");
        assertThat(jdbc.queryForList("SELECT a->>'exerciseId' FROM coach_clients c, jsonb_array_elements(c.coach_notes->'avoidedExercises') a WHERE c.id=?", String.class, link)).containsExactly(target, "ex-1");
        assertThat(jdbc.queryForObject("SELECT coach_notes->>'pinnedNote' FROM coach_clients WHERE id=?", String.class, link)).isEqualTo("Rodilla");
    }

    @Test
    void mergingInAChainKeepsEverySetAndWhatWasPinned() throws Exception {
        String email = user();
        String a = own(email, "A");
        String b = own(email, "B");
        for (String id : List.of(a, a, b, "catalog-c")) {
            fixture(email, id);
            jdbc.update("INSERT INTO workout_sets(id,workout_exercise_id,order_index,type,weight,reps,completed) SELECT gen_random_uuid()::text, e.id, 0, 'normal', 80, 8, true "
                    + "FROM workout_exercises e JOIN workouts w ON w.id=e.workout_id WHERE w.user_email=? AND NOT EXISTS (SELECT 1 FROM workout_sets s WHERE s.workout_exercise_id=e.id)", email);
        }
        jdbc.update("INSERT INTO user_settings(user_email,start_weight,goal_weight,weekly_goal,start_date,kcal) VALUES (?,80,75,-0.5,CURRENT_DATE,2000) ON CONFLICT DO NOTHING", email);
        preferences.updatePreferences(email, com.ascension.dto.WorkoutPreferencesDTO.builder()
                .exerciseNotes(new java.util.HashMap<>(java.util.Map.of(a, "asiento 4", b, "agarre ancho")))
                .restTimers(new java.util.HashMap<>(java.util.Map.of(a, 180, "catalog-c", 60)))
                .exerciseGifs(new java.util.HashMap<>(java.util.Map.of(a, "https://example.com/a.gif")))
                .exerciseAliases(new java.util.HashMap<>(java.util.Map.of(a, "Mi A"))).build());
        var before = workouts.getStats(email);

        merge(email, a, b).andExpect(status().isOk());
        merge(email, b, "catalog-c").andExpect(status().isOk());

        assertThat(workouts.getStats(email)).usingRecursiveComparison().isEqualTo(before);
        assertThat(jdbc.queryForList("SELECT DISTINCT exercise_id FROM workout_exercises e JOIN workouts w ON w.id=e.workout_id WHERE w.user_email=?", String.class, email)).containsExactly("catalog-c");
        assertThat(custom.getCustomExercises(email)).isEmpty();
        var prefs = preferences.getPreferences(email);
        assertThat(prefs.getExerciseNotes()).containsOnly(java.util.Map.entry("catalog-c", "agarre ancho · asiento 4"));
        assertThat(prefs.getRestTimers()).containsOnly(java.util.Map.entry("catalog-c", 60));
        assertThat(prefs.getExerciseGifs()).containsOnly(java.util.Map.entry("catalog-c", "https://example.com/a.gif"));
        assertThat(prefs.getExerciseAliases()).isEmpty();
        // The answer was lost and another tab asks again: nothing is left to move.
        merge(email, a, b).andExpect(status().isNotFound());
    }

    @Test
    void cannotMergeIntoACustomIdThatDoesNotExist() throws Exception {
        String email = user();
        String source = custom.saveCustomExercise(email, CustomExerciseDTO.builder().name("Keep me").muscle("pecho").equipment("barra").build()).getId();
        fixture(email, source);

        mvc.perform(post("/api/workouts/exercises/{id}/merge", source)
                .with(jwt().jwt(j -> j.subject(email).claim("email", email)))
                .contentType("application/json").content("{\"targetExerciseId\":\"" + UUID.randomUUID() + "\"}"))
                .andExpect(status().isNotFound());

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM custom_exercises WHERE id=?", Integer.class, source)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_exercises WHERE exercise_id=?", Integer.class, source)).isEqualTo(1);
    }

    private org.springframework.test.web.servlet.ResultActions merge(String email, String source, String target) throws Exception {
        return mvc.perform(post("/api/workouts/exercises/{id}/merge", source).with(jwt().jwt(j -> j.subject(email).claim("email", email)))
                .contentType("application/json").content("{\"targetExerciseId\":\"" + target + "\"}"));
    }

    private String own(String email, String name) {
        return custom.saveCustomExercise(email, CustomExerciseDTO.builder().name(name).muscle("pecho").equipment("barra").measure("REPS").build()).getId();
    }

    private UUID link(String coach, String client) {
        UUID link = UUID.randomUUID();
        jdbc.update("INSERT INTO coach_clients(id,coach_user_id,client_user_id,status,can_view_training,can_view_nutrition,can_view_body) "
                + "SELECT ?, c.id, a.id, 'ACTIVE', true, true, true FROM users c, users a WHERE c.email=? AND a.email=?", link, coach, client);
        return link;
    }

    private String user() {
        String email = UUID.randomUUID()+"@merge.test";
        users.ensureUserExists(email, "Merge", null);
        return email;
    }

    private void fixture(String email, String source) {
        String workout = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO workouts(id,user_email,name,started_at) VALUES (?,?,?,0)", workout, email, "Workout");
        jdbc.update("INSERT INTO workout_exercises(id,workout_id,exercise_id,order_index) VALUES (?,?,?,0)", UUID.randomUUID().toString(), workout, source);
    }
}
