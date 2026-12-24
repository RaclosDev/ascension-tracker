package com.ascension.service;

import com.ascension.TestcontainersConfiguration;
import com.ascension.dto.CustomExerciseDTO;
import com.ascension.dto.FoodLogDTO;
import com.ascension.dto.UserDataExportDTO;
import com.ascension.dto.WorkoutDTO;
import com.ascension.dto.WorkoutExerciseDTO;
import com.ascension.dto.WorkoutSetDTO;
import com.ascension.dto.WorkoutTemplateDTO;
import com.ascension.dto.TemplateExerciseDTO;
import com.ascension.dto.RecipeDTO;
import com.ascension.model.RestoreMode;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** A copy taken and put back leaves the account as it was, table by table and column by column. */
@SpringBootTest
@org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class BackupRoundTripIntegrationTest {
    private static final long START = 1765560600000L;
    private static final LocalDate DAY = LocalDate.of(2025, 12, 12);

    /** How to reach the rows of each table a copy carries. */
    private static final Map<String, String> CARRIED = Map.ofEntries(
            Map.entry("custom_exercises", "user_email = ?"), Map.entry("food_logs", "user_email = ?"),
            Map.entry("meals", "user_email = ?"), Map.entry("recipes", "user_email = ?"),
            Map.entry("saved_foods", "user_email = ?"), Map.entry("steps_entries", "user_email = ?"),
            Map.entry("weight_entries", "user_email = ?"), Map.entry("user_settings", "user_email = ?"),
            Map.entry("workouts", "user_email = ?"), Map.entry("workout_templates", "user_email = ?"),
            Map.entry("workout_exercises", "workout_id IN (SELECT id FROM workouts WHERE user_email = ?)"),
            Map.entry("workout_sets", "workout_exercise_id IN (SELECT e.id FROM workout_exercises e "
                    + "JOIN workouts w ON w.id = e.workout_id WHERE w.user_email = ?)"),
            Map.entry("workout_template_exercises", "template_id IN (SELECT id FROM workout_templates WHERE user_email = ?)"));

    /** Tables of the account a restore leaves alone: devices, sessions, limits and what the coach wrote. */
    private static final Set<String> LEFT_ALONE = Set.of("push_subscriptions", "rest_timers", "refresh_tokens",
            "coach_access", "idempotent_requests", "ai_quota_usage", "ai_quota_reservations", "deleted_workout_comments");

    /** Columns that may change: keys of the rows, and when each row was written. */
    private static final Set<String> NOT_CARRIED = Set.of(
            "food_logs.id", "food_logs.written_at", "meals.id", "recipes.id", "saved_foods.id", "saved_foods.last_used_at",
            "steps_entries.id", "steps_entries.written_at", "weight_entries.id", "weight_entries.written_at",
            "weight_entries.created_at", "user_settings.id", "user_settings.version", "user_settings.updated_at",
            "workouts.id", "workouts.version", "workout_exercises.id", "workout_exercises.workout_id",
            "workout_sets.id", "workout_sets.workout_exercise_id", "workout_templates.id",
            "workout_template_exercises.template_id");

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired CustomExerciseService custom;
    @Autowired UserDataExportService export;
    @Autowired UserDataRestoreService restore;

    @Test
    void everyTableOfTheAccountIsEitherCarriedOrLeftAloneOnPurpose() {
        Set<String> restored = new HashSet<>(UserOwnedTables.WORKOUT_TABLES);
        Set<String> kept = new HashSet<>();
        UserOwnedTables.DIRECT.forEach(t -> (t.restorable() ? restored : kept).add(t.name()));
        assertThat(restored).as("Add the table to CARRIED, to the export and to the restore").isEqualTo(CARRIED.keySet());
        assertThat(kept).as("Decide whether a copy carries this table").isEqualTo(LEFT_ALONE);
    }

    @ParameterizedTest
    @ValueSource(strings = {"OVERWRITE", "MERGE"})
    void whatIsExportedComesBackTheSame(String mode) throws Exception {
        String email = user();
        fill(email);
        Map<String, Map<String, List<String>>> before = snapshot(email);
        before.forEach((table, columns) -> columns.forEach((column, values) -> assertThat(values)
                .as("Fill %s.%s here, and carry it in the copy or list it in NOT_CARRIED", table, column)
                .anyMatch(value -> value != null && !value.equals("null"))));

        String copy = exported(email);
        for (int i = 0; i < 2; i++) {
            var answer = restored(email, mode, copy);
            assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(200);
            assertThat(snapshot(email)).isEqualTo(before);
        }
    }

    @Test
    void anEmptiedAccountGetsBackEverythingAddingToo() throws Exception {
        String email = user();
        fill(email);
        var before = snapshot(email);
        String copy = exported(email);
        jdbc.update("DELETE FROM user_settings WHERE user_email = ?", email);
        UserOwnedTables.deleteWorkoutsAndTemplates(jdbc, email);
        for (String table : List.of("food_logs", "recipes", "saved_foods", "steps_entries", "weight_entries"))
            jdbc.update("DELETE FROM " + table + " WHERE user_email = ?", email);
        assertThat(restored(email, "MERGE", copy).getStatus()).isEqualTo(200);
        var after = snapshot(email);
        // Adding never touches the settings.
        before.remove("user_settings");
        after.remove("user_settings");
        assertThat(after).isEqualTo(before);
    }

    @ParameterizedTest
    @ValueSource(strings = {"s-", "reps-", "min-", ""})
    void anExerciseOfAnotherAccountKeepsWhatItCountsAndItsPreferences(String prefix) {
        String from = user();
        String id = prefix + UUID.randomUUID();
        jdbc.update("INSERT INTO custom_exercises(id,name,muscle,equipment,user_email) VALUES (?,'Colgado','dorsales','barra',?)", id, from);
        workout(from, START, "Uno", id);
        settings(from, id);
        String to = user();

        restore.restoreUserData(to, RestoreMode.OVERWRITE, false, export.exportUserData(from));

        String now = custom.getCustomExercises(to).getFirst().getId();
        assertThat(now).startsWith(prefix).isNotEqualTo(id);
        assertThat(now.substring(prefix.length())).hasSize(36);
        assertThat(jdbc.queryForList("SELECT exercise_id FROM workout_exercises e JOIN workouts w ON w.id=e.workout_id WHERE w.user_email=?", String.class, to))
                .containsExactly(now);
        String prefs = jdbc.queryForObject("SELECT workout_data::text FROM user_settings WHERE user_email=?", String.class, to);
        assertThat(prefs).contains(now).doesNotContain(id);
        // The other account keeps its own.
        assertThat(custom.getCustomExercises(from)).extracting(CustomExerciseDTO::getId).containsExactly(id);
    }

    /** The plans of a coach point to their exercises: replacing the account must not leave them loose. */
    @Test
    void replacingKeepsTheIdsTheAccountAlreadyHad() {
        String email = user();
        String id = own(email, "Remo raro", "SECONDS");
        workout(email, START, "Uno", id);
        restore.restoreUserData(email, RestoreMode.OVERWRITE, false, export.exportUserData(email));
        assertThat(custom.getCustomExercises(email)).extracting(CustomExerciseDTO::getId).containsExactly(id);
    }

    @Test
    void addingAnExerciseRenamedSinceDoesNotMakeItTwice() {
        String email = user();
        String id = own(email, "Remo raro", "REPS");
        workout(email, START, "Uno", id);
        var copy = export.exportUserData(email);
        jdbc.update("UPDATE custom_exercises SET name='Remo bueno' WHERE id=?", id);
        UserOwnedTables.deleteWorkoutsAndTemplates(jdbc, email);

        restore.restoreUserData(email, RestoreMode.MERGE, false, copy);

        assertThat(custom.getCustomExercises(email)).extracting(CustomExerciseDTO::getName).containsExactly("Remo bueno");
        assertThat(exercisesDone(email)).containsExactly(id);
    }

    @Test
    void addingOneThatCountsSomethingElseDoesNotMixThem() {
        String from = user();
        workout(from, START, "Uno", own(from, "Colgado", "SECONDS"));
        String to = user();
        String mine = own(to, "Colgado", "REPS");
        restore.restoreUserData(to, RestoreMode.MERGE, false, export.exportUserData(from));
        assertThat(exercisesDone(to)).singleElement().satisfies(id -> assertThat(id).startsWith("s-").isNotEqualTo(mine));
    }

    @Test
    void addingKeepsTwoWorkoutsThatStartTogetherAndOneMovedSinceIsStillTheSame() {
        String email = user();
        workout(email, START, "Empuje", "ex-0001");
        workout(email, START, "Tirón", "ex-0001");
        String moved = workout(email, START + 5000, "Pierna", "ex-0001");
        var copy = export.exportUserData(email);
        jdbc.update("UPDATE workouts SET started_at = started_at + 86400000 WHERE id = ?", moved);
        assertThat(restore.restoreUserData(email, RestoreMode.MERGE, false, copy).getWorkoutsRestored()).isZero();

        String other = user();
        assertThat(restore.restoreUserData(other, RestoreMode.MERGE, false, copy).getWorkoutsRestored()).isEqualTo(3);
        jdbc.update("DELETE FROM workout_sets WHERE workout_exercise_id IN (SELECT e.id FROM workout_exercises e JOIN workouts w ON w.id=e.workout_id WHERE w.user_email=? AND w.name='Tirón')", other);
        jdbc.update("DELETE FROM workout_exercises WHERE workout_id IN (SELECT id FROM workouts WHERE user_email=? AND name='Tirón')", other);
        jdbc.update("DELETE FROM workouts WHERE user_email=? AND name='Tirón'", other);
        assertThat(restore.restoreUserData(other, RestoreMode.MERGE, false, copy).getWorkoutsRestored()).isEqualTo(1);
        assertThat(names(other)).containsExactlyInAnyOrder("Empuje", "Tirón", "Pierna");
    }

    /** The answer to a finished workout or food was lost, the copy is put back and the phone sends it again. */
    @Test
    void whatThePhoneSendsAgainAfterARestoreIsRecognised() {
        String email = user();
        String id = workout(email, START, "Empuje", "ex-0001");
        jdbc.update("UPDATE workouts SET client_session_id='phone-1' WHERE id=?", id);
        food(email, "Arroz", 100, "key-1");
        for (RestoreMode mode : RestoreMode.values()) {
            restore.restoreUserData(email, mode, false, export.exportUserData(email));
            assertThat(jdbc.queryForList("SELECT client_session_id FROM workouts WHERE user_email=?", String.class, email)).containsExactly("phone-1");
            assertThat(jdbc.queryForList("SELECT client_key FROM food_logs WHERE user_email=?", String.class, email)).containsExactly("key-1");
        }
    }

    @Test
    void addingACopyFromBeforeAFoodWasCorrectedDoesNotCountItTwice() {
        String email = user();
        food(email, "Arroz", 100, "key-1");
        food(email, "Pan", 50, null);
        var copy = export.exportUserData(email);
        jdbc.update("UPDATE food_logs SET quantity = quantity + 20 WHERE user_email=?", email);
        assertThat(restore.restoreUserData(email, RestoreMode.MERGE, false, copy).getFoodLogsRestored()).isZero();
        assertThat(jdbc.queryForObject("SELECT SUM(quantity) FROM food_logs WHERE user_email=?", Double.class, email)).isEqualTo(190.0);
    }

    @ParameterizedTest
    @ValueSource(strings = {"OVERWRITE", "MERGE"})
    void aRepeatedKeyLosesNoFood(String name) {
        RestoreMode mode = RestoreMode.valueOf(name);
        String from = user();
        food(from, "Pan", 50, "key-1");
        food(from, "Arroz", 100, "key-1");
        var copy = export.exportUserData(from);
        String email = user();
        // The same key as in the copy, in a row with another id.
        food(email, "Arroz", 100, "key-1");
        for (int i = 0; i < 2; i++) {
            restore.restoreUserData(email, mode, false, copy);
            assertThat(jdbc.queryForList("SELECT product FROM food_logs WHERE user_email=?", String.class, email))
                    .containsExactlyInAnyOrder("Pan", "Arroz");
        }
        // Corrected here since: recognised by its key alone.
        copy.setFoodLogs(List.of(copy.getFoodLogs().getLast()));
        jdbc.update("DELETE FROM food_logs WHERE user_email=? AND product='Pan'", email);
        jdbc.update("UPDATE food_logs SET quantity=120 WHERE user_email=?", email);
        assertThat(restore.restoreUserData(email, RestoreMode.MERGE, false, copy).getFoodLogsRestored()).isZero();
    }

    @Test
    void twoTemplatesOrRecipesWithTheSameNameAreBothKept() {
        String email = user();
        var twice = UserDataExportDTO.builder().version("1.0")
                .workoutTemplates(List.of(template("Torso", "ex-0001"), template("Torso", "ex-0002")))
                .recipes(List.of(RecipeDTO.builder().name("Bol").totalKcal(400).build(), RecipeDTO.builder().name("Bol").totalKcal(600).build()))
                .build();
        for (int i = 0; i < 2; i++) {
            restore.restoreUserData(email, RestoreMode.MERGE, false, twice);
            assertThat(count("workout_templates", email)).isEqualTo(2);
            assertThat(count("recipes", email)).isEqualTo(2);
        }
    }

    /** The first versions left out the type of the set and whether it was done. */
    @Test
    void aCopyOfTheFirstVersionsIsAccepted() throws Exception {
        String email = user();
        var answer = restored(email, "OVERWRITE", """
                {"version":"1.0","workouts":[{"name":"Viejo","startedAt":1600000000000,"exercises":[
                  {"exerciseId":"ex-0001","sets":[{"weight":"50","reps":"10"}]}]}]}""");
        assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(200);
        assertThat(jdbc.queryForMap("SELECT type, completed FROM workout_sets s JOIN workout_exercises e ON e.id=s.workout_exercise_id "
                + "JOIN workouts w ON w.id=e.workout_id WHERE w.user_email=?", email)).containsEntry("type", "normal").containsEntry("completed", true);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"version\":\"1.0\",\"workouts\":[{\"name\":\"Cort",
            "{\"version\":\"2.0\",\"workouts\":[]}",
            "{\"version\":\"1.0\"}",
            "{\"version\":\"1.0\",\"workouts\":[null]}",
            "{\"version\":\"1.0\",\"foodLogs\":[{\"date\":\"2025-12-12\",\"product\":\"x\",\"quantity\":-1}]}",
            "{\"version\":\"1.0\",\"userSettings\":{\"kcal\":2000}}",
            "{\"version\":\"1.0\",\"weightEntries\":[{\"date\":\"2025-12-12\",\"weight\":80},{\"date\":\"2025-12-13\"}]}"})
    void aBrokenCopyChangesNothing(String copy) throws Exception {
        String email = user();
        fill(email);
        var before = snapshot(email);
        assertThat(restored(email, "OVERWRITE", copy).getStatus()).isBetween(400, 499);
        assertThat(snapshot(email)).isEqualTo(before);
    }

    @Test
    void failingHalfwayLeavesEverythingAsItWas() {
        String email = user();
        fill(email);
        var before = snapshot(email);
        var copy = export.exportUserData(email);
        jdbc.execute("ALTER TABLE weight_entries ADD CONSTRAINT reject_restore_test CHECK (weight <> 77.7) NOT VALID");
        try {
            copy.getWeightEntries().getFirst().setWeight(77.7);
            for (RestoreMode mode : RestoreMode.values()) {
                copy.getWeightEntries().getFirst().setDate(DAY.minusDays(30));
                assertThatThrownBy(() -> restore.restoreUserData(email, mode, false, copy)).isInstanceOf(RuntimeException.class);
                assertThat(snapshot(email)).isEqualTo(before);
            }
        } finally {
            jdbc.execute("ALTER TABLE weight_entries DROP CONSTRAINT reject_restore_test");
        }
    }

    /** Ids of somebody else in the file: nothing of theirs is read, moved or renamed. */
    @Test
    void aTamperedCopyCannotReachAnotherAccount() {
        String victim = user();
        fill(victim);
        var before = snapshot(victim);
        UUID day = jdbc.queryForObject("SELECT program_day_id FROM workouts WHERE user_email=? LIMIT 1", UUID.class, victim);
        String theirs = custom.getCustomExercises(victim).getFirst().getId();
        String email = user();
        var copy = export.exportUserData(victim);
        copy.setUserEmail(victim);
        copy.getCustomExercises().forEach(ex -> ex.setName("Robado"));
        for (RestoreMode mode : RestoreMode.values()) {
            restore.restoreUserData(email, mode, true, copy);
            assertThat(snapshot(victim)).isEqualTo(before);
            assertThat(custom.getCustomExercises(email)).extracting(CustomExerciseDTO::getId).doesNotContain(theirs);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workouts WHERE user_email=? AND program_day_id=?", Integer.class, email, day)).isZero();
        }
    }

    private Map<String, Map<String, List<String>>> snapshot(String email) {
        Map<String, Map<String, List<String>>> all = new TreeMap<>();
        CARRIED.forEach((table, where) -> {
            Map<String, List<String>> columns = new TreeMap<>();
            List<String> names = jdbc.queryForList("SELECT column_name FROM information_schema.columns WHERE table_schema='public' "
                    + "AND table_name=? ORDER BY 1", String.class, table).stream()
                    .filter(c -> !NOT_CARRIED.contains(table + "." + c)).toList();
            // Whole rows, so that a value cannot change places with another's.
            columns.put("*", jdbc.queryForList("SELECT concat_ws('|', " + String.join(", ", names.stream()
                    .map(c -> "'" + c + "=' || COALESCE(" + c + "::text, '-')").toList()) + ") FROM " + table + " WHERE " + where + " ORDER BY 1", String.class, email));
            for (String column : names)
                columns.put(column, jdbc.queryForList("SELECT " + column + "::text FROM " + table + " WHERE " + where + " ORDER BY 1", String.class, email));
            all.put(table, columns);
        });
        return all;
    }

    private String exported(String email) throws Exception {
        return mvc.perform(get("/api/user/export").with(signedIn(email))).andReturn().getResponse()
                .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
    }

    private MockHttpServletResponse restored(String email, String mode, String copy) throws Exception {
        return mvc.perform(post("/api/user/restore").param("mode", mode).with(signedIn(email))
                .contentType("application/json").content(copy)).andReturn().getResponse();
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor signedIn(String email) {
        return jwt().jwt(j -> j.subject(email).claim("email", email).claim("auth_time", Instant.now().getEpochSecond()));
    }

    private String user() {
        String email = UUID.randomUUID() + "@round.test";
        users.ensureUserExists(email, "Round", null);
        jdbc.update("DELETE FROM meals WHERE user_email=?", email);
        jdbc.update("DELETE FROM user_settings WHERE user_email=?", email);
        return email;
    }

    private String own(String email, String name, String measure) {
        return custom.saveCustomExercise(email, CustomExerciseDTO.builder().name(name).muscle("dorsales").equipment("polea").measure(measure).build()).getId();
    }

    private List<String> exercisesDone(String email) {
        return jdbc.queryForList("SELECT e.exercise_id FROM workout_exercises e JOIN workouts w ON w.id=e.workout_id WHERE w.user_email=?", String.class, email);
    }

    private List<String> names(String email) {
        return jdbc.queryForList("SELECT name FROM workouts WHERE user_email=?", String.class, email);
    }

    private int count(String table, String email) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + table + " WHERE user_email=?", Integer.class, email);
    }

    private static WorkoutTemplateDTO template(String name, String exercise) {
        return WorkoutTemplateDTO.builder().name(name).exercises(List.of(TemplateExerciseDTO.builder().exerciseId(exercise).sets(3).build())).build();
    }

    private String workout(String email, long start, String name, String exercise) {
        String id = UUID.randomUUID().toString();
        String block = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO workouts(id,user_email,name,started_at,finished_at,notes) VALUES (?,?,?,?,?,'Nota «ñ»\nsegunda')", id, email, name, start, start + 3600000);
        jdbc.update("INSERT INTO workout_exercises(id,workout_id,exercise_id,order_index,notes,superset_id,variant_grip,variant_machine,video_url,video_set,video_seconds) "
                + "VALUES (?,?,?,0,'Codos','ss-1','Prono','Technogym','https://example.com/v',1,30)", block, id, exercise);
        jdbc.update("INSERT INTO workout_sets(id,workout_exercise_id,order_index,type,weight,reps,distance,duration,rpe,rir,completed) VALUES (?,?,0,'normal',82.25,8,'5.2','35:00','8.5','1.5',true)", UUID.randomUUID().toString(), block);
        jdbc.update("INSERT INTO workout_sets(id,workout_exercise_id,order_index,type,completed,skip_reason) VALUES (?,?,1,'warmup',false,'Dolor')", UUID.randomUUID().toString(), block);
        return id;
    }

    private void food(String email, String product, double quantity, String key) {
        jdbc.update("INSERT INTO food_logs(user_email,log_date,meal_index,meal_key,meal_name,meal_icon,product,quantity,kcal,protein,carbs,fat,portions_json,client_key) "
                + "VALUES (?,?,0,'meal-1','Desayuno','sun',?,?,130.5,2.7,28.1,0.3,'{\"units\": 2}',?)", email, DAY, product, quantity, key);
    }

    private void settings(String email, String exercise) {
        String prefs = """
                {"globalMachines":["Technogym"],"globalGrips":["Prono"],"exerciseAliases":{"%1$s":"Alias"},
                 "exerciseVariants":{"%1$s":{"grips":["Prono"],"machines":[]}},"hiddenEquipments":[],
                 "exerciseGifs":{"%1$s":"https://example.com/a.gif"},"restTimers":{"%1$s":120},"restPreset":60,
                 "exerciseNotes":{"%1$s":"asiento en 4"}}""".formatted(exercise);
        jdbc.update("""
                INSERT INTO user_settings(user_email,start_weight,goal_weight,weekly_goal,start_date,kcal,macro_strategy,
                  custom_protein_pct,custom_fat_pct,custom_carbs_pct,custom_protein_grams,custom_fat_grams,custom_carbs_grams,
                  age,height_cm,sex,activity_factor,step_goal,app_modules,workout_data)
                VALUES (?,82.5,75.5,-0.5,'2025-01-02',2150,'CUSTOM',30,25,45,160,60,220,33,181,'M',1.55,9000,'FULL',CAST(? AS jsonb))
                """, email, prefs);
    }

    /** At least one row in every table and a value in every column. */
    private void fill(String email) {
        UUID owner = jdbc.queryForObject("SELECT id FROM users WHERE email=?", UUID.class, email);
        UUID program = UUID.randomUUID();
        UUID day = UUID.randomUUID();
        jdbc.update("INSERT INTO programs(id,owner_user_id,name,weeks,is_library) VALUES (?,?,'Bloque',1,false)", program, owner);
        jdbc.update("INSERT INTO program_days(id,program_id,week,day_index,name) VALUES (?,?,1,1,'Día')", day, program);
        String held = own(email, "Colgado", "SECONDS");
        own(email, "Sin usar", null);
        String first = workout(email, START, "Empuje", held);
        workout(email, START, "Tirón", "ex-0001");
        workout(email, START + 86400000, "Empuje", held);
        jdbc.update("UPDATE workouts SET client_session_id='phone-1', program_day_id=?, program_origin='PRESCRIBED_MODIFIED' WHERE id=?", day, first);
        for (String name : List.of("Torso", "Torso", "Pierna")) {
            String id = UUID.randomUUID().toString();
            jdbc.update("INSERT INTO workout_templates(id,user_email,name) VALUES (?,?,?)", id, email, name);
            jdbc.update("INSERT INTO workout_template_exercises(template_id,exercise_id,order_index,variant_grip,variant_machine,set_count,superset_group) VALUES (?,?,0,'Neutro','Hammer',4,1)", id, held);
            jdbc.update("INSERT INTO workout_template_exercises(template_id,exercise_id,order_index) VALUES (?,'ex-0001',1)", id);
        }
        jdbc.update("INSERT INTO meals(user_email,meal_key,name,icon,protein_pct,fixed_protein,carbs_pct,fixed_carbs,fat_pct,fixed_fat,sort_order,start_time,end_time,is_default) "
                + "VALUES (?,'meal-1','Desayuno','sun',25,30.5,30,40,20,10,0,'08:00','10:30',true)", email);
        jdbc.update("INSERT INTO meals(user_email,meal_key,name,icon,sort_order,is_default) VALUES (?,'meal-2','Cena','moon',1,false)", email);
        food(email, "Arroz", 100, "key-1");
        food(email, "Arroz", 100, null);
        jdbc.update("INSERT INTO recipes(user_email,name,description,total_kcal,total_protein,total_carbs,total_fat,servings) VALUES (?,'Bol','Arroz 100 g',500.5,30,60,12,3)", email);
        jdbc.update("INSERT INTO recipes(user_email,name,total_kcal,total_protein,total_carbs,total_fat) VALUES (?,'Bol',600,31,61,13)", email);
        jdbc.update("INSERT INTO saved_foods(user_email,name,brand,kcal_per100g,protein_per100g,carbs_per100g,fat_per100g,serving_size,serving_label) VALUES (?,'Yogur','Marca',60,10,4,0.2,125,'envase')", email);
        jdbc.update("INSERT INTO steps_entries(user_email,date,steps) VALUES (?,?,8123)", email, DAY);
        jdbc.update("INSERT INTO weight_entries(user_email,date,weight) VALUES (?,?,80.35)", email, DAY);
        settings(email, held);
    }
}
