package com.ascension.controller;

import com.ascension.TestcontainersConfiguration;
import com.ascension.service.UserService;
import com.ascension.support.DisabledIfDockerUnavailable;
import com.ascension.util.AppClock;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The coach's date filters compare stored times as plain numbers, so they can use an index. Old rows keep
 * seconds and new ones milliseconds: both must land on the same day as before, in the client's time zone.
 */
@SpringBootTest
@org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class WorkoutTimeFiltersIntegrationTest {

    private static final String TRAINING =
            "{\"training\":true,\"nutrition\":false,\"body\":false,\"editTraining\":false,\"editNutrition\":false}";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired ObjectMapper json;

    @Test
    void theWeekCountsWorkoutsByTheClientsDayWhetherStoredInSecondsOrMilliseconds() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), TRAINING);
        LocalDate monday = AppClock.today().minusWeeks(1).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate sunday = monday.plusDays(6);

        workout(client, monday, LocalTime.of(0, 30), false, "squat", 100, 5);           // first minutes of the week
        workout(client, monday.plusDays(2), LocalTime.NOON, true, "squat", 100, 5);     // seconds
        workout(client, sunday, LocalTime.of(23, 30), false, "squat", 100, 5);          // ends on the Monday after
        workout(client, monday.minusDays(1), LocalTime.of(23, 30), true, "squat", 100, 5); // the Sunday before
        workout(client, sunday.plusDays(1), LocalTime.of(0, 10), true, "squat", 100, 5);   // the Monday after, newest

        mvc.perform(as(get("/api/coach/clients/week").param("start", monday.toString()), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rows[0].linkId").value(linkId))
                .andExpect(jsonPath("$.rows[0].training.done").value(3))
                .andExpect(jsonPath("$.rows[0].training.free").value(3))
                .andExpect(jsonPath("$.rows[0].lastActivity").value(sunday.plusDays(1).toString()));

        mvc.perform(as(get("/api/coach/clients/status"), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].linkId").value(linkId))
                .andExpect(jsonPath("$[0].lastWorkout").value(sunday.plusDays(1).toString()));
    }

    @Test
    void theNewestWorkoutInMillisecondsWinsOverOlderOnesInSeconds() throws Exception {
        String coach = coach();
        String client = user();
        accept(client, invite(coach), TRAINING);
        LocalDate today = AppClock.today();
        workout(client, today.minusDays(9), LocalTime.NOON, true, "squat", 100, 5);
        workout(client, today.minusDays(2), LocalTime.NOON, false, "squat", 100, 5);

        mvc.perform(as(get("/api/coach/clients/status"), coach))
                .andExpect(jsonPath("$[0].lastWorkout").value(today.minusDays(2).toString()));
    }

    @Test
    void theHomeReadsTheLast42DaysOfWorkoutsStoredInSeconds() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), TRAINING);
        Instant now = Instant.now();
        secondsWorkout(client, now.minus(50, ChronoUnit.DAYS), "squat", 300, 1);  // too old
        secondsWorkout(client, now.minus(30, ChronoUnit.DAYS), "squat", 100, 5);  // 116.7, three weeks before
        String best = secondsWorkout(client, now.minus(3, ChronoUnit.DAYS), "squat", 120, 3);
        LocalDate bestDay = now.minus(3, ChronoUnit.DAYS).minus(1, ChronoUnit.HOURS).atZone(AppClock.ZONE).toLocalDate();

        mvc.perform(as(get("/api/coach/home"), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lifts.length()").value(1))
                .andExpect(jsonPath("$.lifts[0].linkId").value(linkId))
                .andExpect(jsonPath("$.lifts[0].workoutId").value(best))
                .andExpect(jsonPath("$.lifts[0].date").value(bestDay.toString()))
                .andExpect(jsonPath("$.lifts[0].e1rm").value(132.0))
                .andExpect(jsonPath("$.lifts[0].trend").value(15.3));
    }

    /** An hour of workout from {@code time} on {@code day} in Madrid, the default review zone: it belongs to that day. */
    private void workout(String email, LocalDate day, LocalTime time, boolean seconds, String exercise,
                         double weight, int reps) {
        insert(email, day.atTime(time).atZone(AppClock.ZONE).toInstant().plus(1, ChronoUnit.HOURS), seconds, exercise, weight, reps);
    }

    private String secondsWorkout(String email, Instant done, String exercise, double weight, int reps) {
        return insert(email, done, true, exercise, weight, reps);
    }

    private String insert(String email, Instant done, boolean seconds, String exercise, double weight, int reps) {
        String id = UUID.randomUUID().toString();
        long end = seconds ? done.getEpochSecond() : done.toEpochMilli();
        long start = end - (seconds ? 3_600 : 3_600_000);
        jdbc.update("INSERT INTO workouts (id, name, user_email, started_at, finished_at) VALUES (?, 'Sesión', ?, ?, ?)",
                id, email, start, end);
        jdbc.update("INSERT INTO workout_exercises (id, workout_id, exercise_id, order_index) VALUES (?, ?, ?, 0)",
                id + "-e", id, exercise);
        jdbc.update("INSERT INTO workout_sets (id, workout_exercise_id, completed, reps, weight, type, order_index) "
                + "VALUES (?, ?, true, ?, ?, 'normal', 0)", id + "-s", id + "-e", reps, weight);
        return id;
    }

    private MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request, String email) {
        return request.with(jwt().jwt(j -> j.subject(email).claim("email", email)));
    }

    private String invite(String coach) throws Exception {
        JsonNode created = json.readTree(mvc.perform(as(post("/api/coach/invitations"), coach))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        return created.get("token").asString();
    }

    private String accept(String client, String token, String permissions) throws Exception {
        JsonNode link = json.readTree(mvc.perform(as(post("/api/coaching/invitations/{token}/accept", token)
                        .contentType("application/json").content(permissions), client))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        return link.get("linkId").asString();
    }

    private String coach() throws Exception {
        String email = user();
        mvc.perform(as(post("/api/coach/profile"), email)).andExpect(status().isOk());
        return email;
    }

    private String user() {
        String email = UUID.randomUUID() + "@clock.test";
        users.ensureUserExists(email, "Clock Test", null);
        return email;
    }
}
