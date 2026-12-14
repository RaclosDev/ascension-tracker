package com.ascension.controller;

import com.ascension.TestcontainersConfiguration;
import com.ascension.service.UserService;
import com.ascension.support.DisabledIfDockerUnavailable;
import com.ascension.support.QueryCounter;
import com.ascension.util.AppClock;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The Monday review reads every client of the coach: its queries must not grow with them (it used to run one
 * macros lookup per client and day with food, 55 queries with 50 clients). Each client here shares everything,
 * follows a program and a nutrition plan and logged food, so every per-client path is exercised.
 */
@SpringBootTest
@org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
@DisabledIfDockerUnavailable
@Import({TestcontainersConfiguration.class, QueryCounter.class})
class CoachWeekReviewQueryCountIntegrationTest {

    private static final String ALL = "{\"training\":true,\"nutrition\":true,\"body\":true,"
            + "\"editTraining\":true,\"editNutrition\":true}";
    private static final String PLAN = """
            {"training":{"protein":180,"carbs":300,"fat":70},"rest":{"protein":180,"carbs":150,"fat":80}}
            """;
    private static final int TRAINING_KCAL = 180 * 4 + 300 * 4 + 70 * 9;
    private static final int REST_KCAL = 180 * 4 + 150 * 4 + 80 * 9;
    // Monday and Thursday of a two-week program.
    private static final String PROGRAM = """
            {"name":"Fuerza","status":"READY","weeks":2,"days":[
              {"week":1,"dayIndex":1,"name":"Torso","exercises":[
                {"exerciseId":"bench-press","exerciseName":"Press banca","sets":4,"repsMin":6,"repsMax":8}]},
              {"week":1,"dayIndex":4,"name":"Pierna","exercises":[
                {"exerciseId":"squat","exerciseName":"Sentadilla","sets":4,"repsMin":6,"repsMax":8}]}]}
            """;

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired ObjectMapper json;

    private final LocalDate monday = AppClock.today().minusWeeks(2).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));

    @Test
    void theQueriesDoNotGrowWithTheClientsAndTheTargetsFollowEachDay() throws Exception {
        String small = coachWith(2);
        String large = coachWith(8);

        long smallQueries = queries(small, 2);
        long largeQueries = queries(large, 8);
        System.out.println("COACH_WEEK_QUERY_COUNT 2 clients=" + smallQueries + " 8 clients=" + largeQueries);
        assertThat(largeQueries).isEqualTo(smallQueries);
        // Auth and rate limiting plus six reads: coach, facts, assignments, program days, food and plans.
        assertThat(largeQueries).isLessThanOrEqualTo(12);
    }

    /** Runs the review, checks each row, and returns the statements it sent. */
    private long queries(String coach, int clients) {
        MvcResult[] result = new MvcResult[1];
        long count = QueryCounter.count(() -> {
            try {
                result[0] = mvc.perform(as(get("/api/coach/clients/week").param("start", monday.toString()), coach))
                        .andExpect(status().isOk()).andReturn();
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
            return null;
        });
        JsonNode rows;
        try {
            rows = json.readTree(result[0].getResponse().getContentAsString()).get("rows");
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        assertThat(rows).hasSize(clients);
        for (JsonNode row : rows) {
            assertThat(row.get("training").get("planned").asInt()).isEqualTo(2);
            assertThat(row.get("training").get("done").asInt()).isZero();
            JsonNode food = row.get("food");
            // Monday is a training day and Tuesday and Wednesday rest days, each against the plan in force.
            assertThat(food.get("days").asInt()).isEqualTo(3);
            assertThat(food.get("planDays").asInt()).isEqualTo(3);
            assertThat(food.get("kcalTarget").asInt()).isEqualTo(Math.round((TRAINING_KCAL + 2 * REST_KCAL) / 3f));
            assertThat(food.get("kcal").asInt()).isEqualTo(2000);
            assertThat(food.get("proteinTarget").asInt()).isEqualTo(180);
        }
        return count;
    }

    private String coachWith(int clients) throws Exception {
        String coach = user();
        mvc.perform(as(post("/api/coach/profile"), coach)).andExpect(status().isOk());
        for (int i = 0; i < clients; i++) client(coach);
        return coach;
    }

    private void client(String coach) throws Exception {
        String client = user();
        String linkId = accept(client, invite(coach));
        jdbc.update("""
                UPDATE coach_clients SET created_at = now() - interval '60 days',
                       setup_started_at = now() - interval '60 days', followup_started_at = now() - interval '60 days',
                       coaching_setup = '{"reviewed":true,"stepGoal":8000,"services":{"nutrition":true,"training":true,"progress":true}}'::jsonb
                WHERE id = ?::uuid
                """, linkId);
        mvc.perform(as(put("/api/coach/clients/{linkId}/nutrition-plan", linkId), coach)
                .contentType("application/json").content(PLAN)).andExpect(status().isOk());
        jdbc.update("UPDATE nutrition_plans SET created_at = ? WHERE coach_link_id = ?::uuid",
                java.sql.Timestamp.valueOf(monday.minusDays(30).atStartOfDay()), linkId);
        String program = json.readTree(mvc.perform(as(post("/api/coach/programs"), coach)
                        .contentType("application/json").content(PROGRAM))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asString();
        mvc.perform(as(post("/api/coach/clients/{linkId}/programs", linkId), coach).contentType("application/json")
                        .content("{\"programId\":\"" + program + "\",\"startDate\":\"" + AppClock.today() + "\"}"))
                .andExpect(status().isCreated());
        jdbc.update("UPDATE program_assignments SET start_date = ? WHERE coach_link_id = ?::uuid", monday, linkId);
        for (int day = 0; day < 3; day++) {
            jdbc.update("""
                    INSERT INTO food_logs (user_email, log_date, meal_index, product, quantity, kcal, protein, carbs, fat)
                    VALUES (?, ?, 0, 'Arroz', 100, 2000, 150, 200, 60)
                    """, client, monday.plusDays(day));
        }
        for (int day = 0; day < 7; day++) {
            jdbc.update("INSERT INTO weight_entries (user_email, date, weight) VALUES (?, ?, 80)", client, monday.plusDays(day));
            jdbc.update("INSERT INTO steps_entries (user_email, date, steps) VALUES (?, ?, 9000)", client, monday.plusDays(day));
        }
    }

    private MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request, String email) {
        return request.with(jwt().jwt(j -> j.subject(email).claim("email", email)));
    }

    private String invite(String coach) throws Exception {
        return json.readTree(mvc.perform(as(post("/api/coach/invitations"), coach))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("token").asString();
    }

    private String accept(String client, String token) throws Exception {
        return json.readTree(mvc.perform(as(post("/api/coaching/invitations/{token}/accept", token)
                        .contentType("application/json").content(ALL), client))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("linkId").asString();
    }

    private String user() {
        String email = UUID.randomUUID() + "@week-count.test";
        users.ensureUserExists(email, "Week Count", null);
        return email;
    }
}
