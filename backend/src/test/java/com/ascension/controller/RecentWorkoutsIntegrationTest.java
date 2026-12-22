package com.ascension.controller;

import com.ascension.TestcontainersConfiguration;
import com.ascension.service.UserService;
import com.ascension.service.WorkoutService;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.hibernate.SessionFactory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import jakarta.persistence.EntityManagerFactory;
import java.time.Duration;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The "recent" lists and the exercise history: bounded, and with only what their screens read. */
@SpringBootTest
@org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
@TestPropertySource(properties = "spring.jpa.properties.hibernate.generate_statistics=true")
class RecentWorkoutsIntegrationTest {

    private static final long DAY = Duration.ofDays(1).toMillis();

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired ObjectMapper json;
    @Autowired EntityManagerFactory entityManagerFactory;
    @Autowired WorkoutService workouts;

    @Test
    void theAthleteGetsAYearAtMostWithoutNotesVideosOrSetIds() throws Exception {
        String athlete = user();
        long now = System.currentTimeMillis();
        String recent = workout(athlete, now - 10 * DAY, "squat", 3, true);
        workout(athlete, now - 400 * DAY, "squat", 1, false);

        String body = mvc.perform(as(get("/api/workouts/recent").param("since", "0"), athlete))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(recent))
                .andExpect(jsonPath("$[0].name").value("Pierna"))
                .andExpect(jsonPath("$[0].exercises[0].exerciseId").value("squat"))
                .andExpect(jsonPath("$[0].exercises[0].variant.grip").value("Cerrado"))
                .andExpect(jsonPath("$[0].exercises[0].sets.length()").value(3))
                // Sets that were not completed stay: "repeat workout" and the previous-set hints count them.
                .andExpect(jsonPath("$[0].exercises[0].sets[2].completed").value(false))
                .andExpect(jsonPath("$[0].exercises[0].sets[0].weight").value("100.5"))
                .andExpect(jsonPath("$[0].exercises[0].sets[0].reps").value("5"))
                .andExpect(jsonPath("$[0].exercises[0].sets[0].type").value("normal"))
                .andReturn().getResponse().getContentAsString();
        JsonNode workout = json.readTree(body).get(0);
        assertThat(workout.has("notes")).isFalse();
        assertThat(workout.has("programDayId")).isFalse();
        JsonNode exercise = workout.get("exercises").get(0);
        assertThat(exercise.has("id")).isFalse();
        assertThat(exercise.has("notes")).isFalse();
        assertThat(exercise.has("videoUrl")).isFalse();
        JsonNode set = exercise.get("sets").get(0);
        assertThat(set.has("id")).isFalse();
        assertThat(set.has("rpe")).isFalse();
        assertThat(set.has("rir")).isFalse();
        assertThat(set.has("skipReason")).isFalse();

        // until is exclusive (on the start time) and lets a past week be asked for alone.
        long started = now - 10 * DAY - 3_600_000;
        mvc.perform(as(get("/api/workouts/recent").param("since", String.valueOf(now - 20 * DAY))
                        .param("until", String.valueOf(started)), athlete))
                .andExpect(jsonPath("$.length()").value(0));
        mvc.perform(as(get("/api/workouts/recent").param("since", String.valueOf(now - 20 * DAY))
                        .param("until", String.valueOf(started + 1)), athlete))
                .andExpect(jsonPath("$.length()").value(1));
        mvc.perform(as(get("/api/workouts/recent").param("since", String.valueOf(now - 401 * DAY))
                        .param("until", String.valueOf(now - 399 * DAY)), athlete))
                .andExpect(jsonPath("$.length()").value(1));
        mvc.perform(as(get("/api/workouts/recent").param("since", "0").param("until", "-1"), athlete))
                .andExpect(status().isBadRequest());
    }

    @Test
    void theCoachAlsoGetsNotesEffortAndExerciseIds() throws Exception {
        String coach = user();
        mvc.perform(as(post("/api/coach/profile"), coach)).andExpect(status().isOk());
        String athlete = user();
        JsonNode created = json.readTree(mvc.perform(as(post("/api/coach/invitations"), coach))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String linkId = json.readTree(mvc.perform(as(post("/api/coaching/invitations/{token}/accept",
                                created.get("token").asString()).contentType("application/json")
                        .content("{\"training\":true,\"nutrition\":false,\"body\":false}"), athlete))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("linkId").asString();
        String id = workout(athlete, System.currentTimeMillis() - DAY, "bench", 2, false);

        mvc.perform(as(get("/api/coach/clients/{linkId}/workouts/recent", linkId).param("since", "0"), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].notes").value("Buenas sensaciones"))
                .andExpect(jsonPath("$[0].exercises[0].id").value(id + "-e"))
                .andExpect(jsonPath("$[0].exercises[0].sets[0].rpe").value("8"))
                .andExpect(jsonPath("$[0].exercises[0].sets[0].rir").value("2"))
                .andExpect(jsonPath("$[0].exercises[0].notes").doesNotExist())
                .andExpect(jsonPath("$[0].exercises[0].sets[0].id").doesNotExist());
    }

    @Test
    void exerciseHistoryReturnsTheNewestHundredInFewQueries() throws Exception {
        String athlete = user();
        long now = System.currentTimeMillis();
        for (int i = 0; i < 105; i++) {
            workout(athlete, now - i * DAY, "row", 2, false);
        }
        String body = mvc.perform(as(get("/api/workouts/exercise-history/row"), athlete))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(100))
                .andExpect(jsonPath("$[0].sets.length()").value(2))
                .andReturn().getResponse().getContentAsString();
        JsonNode list = json.readTree(body);
        assertThat(list.get(0).get("sets").get(0).get("weight").asString()).isEqualTo("100.5");

        // One query for the appearances and one batch for their sets.
        var statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        // The counter is shared with the notification poller, which runs every second: keep the quietest reading.
        long statements = Long.MAX_VALUE;
        for (int i = 0; i < 3; i++) {
            statistics.clear();
            assertThat(workouts.getExerciseHistory(athlete, "row")).hasSize(100);
            statements = Math.min(statements, statistics.getPrepareStatementCount());
        }
        System.out.println("EXERCISE_HISTORY_QUERY_COUNT=" + statements);
        assertThat(statements).isLessThanOrEqualTo(2);
    }

    /** A workout with one exercise and its sets, the last one left undone when asked. */
    private String workout(String email, long finishedAt, String exercise, int sets, boolean lastUndone) {
        String id = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO workouts (id, name, user_email, started_at, finished_at, notes) "
                + "VALUES (?, 'Pierna', ?, ?, ?, 'Buenas sensaciones')", id, email, finishedAt - 3_600_000, finishedAt);
        jdbc.update("INSERT INTO workout_exercises (id, workout_id, exercise_id, order_index, notes, video_url, variant_grip) "
                + "VALUES (?, ?, ?, 0, 'Codos cerrados', 'https://video.test/1', 'Cerrado')", id + "-e", id, exercise);
        for (int i = 0; i < sets; i++) {
            jdbc.update("INSERT INTO workout_sets (id, workout_exercise_id, completed, reps, weight, type, rpe, rir, order_index) "
                    + "VALUES (?, ?, ?, 5, 100.5, 'normal', '8', '2', ?)", id + "-s" + i, id + "-e", !(lastUndone && i == sets - 1), i);
        }
        return id;
    }

    private MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request, String email) {
        return request.with(jwt().jwt(j -> j.subject(email).claim("email", email)));
    }

    private String user() {
        String email = UUID.randomUUID() + "@recent.test";
        users.ensureUserExists(email, "Recent Test", null);
        return email;
    }
}
