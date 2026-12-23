package com.ascension.controller;

import com.ascension.TestcontainersConfiguration;
import com.ascension.dto.WeightEntryDTO;
import com.ascension.service.UserService;
import com.ascension.service.WeightService;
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
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The coach's Monday review: the week of each client, only what they share, and why each row is where it is. */
@SpringBootTest
@org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class CoachWeekReviewIntegrationTest {

    private static final String BODY_AND_FOOD = "{\"training\":false,\"nutrition\":true,\"body\":true}";
    private static final String TRAINING_ONLY = "{\"training\":true,\"nutrition\":false,\"body\":false}";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired WeightService weights;
    @Autowired ObjectMapper json;

    @Test
    void theWeekShowsWhatTheClientSharesAndWhyTheRowIsRed() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), BODY_AND_FOOD);
        LocalDate monday = AppClock.today().minusWeeks(2).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        startedLongAgo(linkId, "{\"reviewed\":true,\"stepGoal\":10000,\"goalWeight\":70,"
                + "\"services\":{\"nutrition\":true,\"training\":false,\"progress\":true}}");
        // The weight goes up while the goal is to lose: red.
        for (int day = 0; day < 7; day++) {
            weights.saveEntry(client, WeightEntryDTO.builder().date(monday.minusDays(7 - day)).weight(80.0).build());
            weights.saveEntry(client, WeightEntryDTO.builder().date(monday.plusDays(day)).weight(81.0).build());
        }
        for (int day = 0; day < 7; day++) {
            jdbc.update("INSERT INTO steps_entries (user_email, date, steps) VALUES (?, ?, ?)", client, monday.plusDays(day), 6000);
        }
        // Food on two days only.
        for (int day = 0; day < 2; day++) {
            jdbc.update("""
                    INSERT INTO food_logs (user_email, log_date, meal_index, product, quantity, kcal, protein, carbs, fat)
                    VALUES (?, ?, 0, 'Arroz', 100, 1800, 90, 200, 60)
                    """, client, monday.plusDays(day));
        }

        mvc.perform(as(get("/api/coach/clients/week").param("start", monday.plusDays(3).toString()), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.start").value(monday.toString()))
                .andExpect(jsonPath("$.days").value(7))
                .andExpect(jsonPath("$.rows[0].linkId").value(linkId))
                .andExpect(jsonPath("$.rows[0].level").value("RED"))
                .andExpect(jsonPath("$.rows[0].weight.average").value(81.0))
                .andExpect(jsonPath("$.rows[0].weight.change").value(1.0))
                .andExpect(jsonPath("$.rows[0].weight.days").value(7))
                .andExpect(jsonPath("$.rows[0].steps.average").value(6000))
                .andExpect(jsonPath("$.rows[0].steps.goal").value(10000))
                .andExpect(jsonPath("$.rows[0].food.days").value(2))
                .andExpect(jsonPath("$.rows[0].food.kcal").value(1800))
                .andExpect(jsonPath("$.rows[0].food.protein").value(90))
                .andExpect(jsonPath("$.rows[0].training").doesNotExist())
                .andExpect(jsonPath("$.rows[0].checkin").value("MISSING"))
                .andExpect(jsonPath("$.rows[0].signals[?(@.reason == 'WEIGHT_UP')].level").value("RED"))
                .andExpect(jsonPath("$.rows[0].signals[?(@.reason == 'FEW_STEPS')].value").value(60))
                .andExpect(jsonPath("$.rows[0].signals[?(@.reason == 'FEW_FOOD_DAYS')].value").value(5))
                .andExpect(jsonPath("$.rows[0].signals[?(@.reason == 'CHECKIN_MISSING')]").exists());
    }

    @Test
    void aFewHundredGramsTheWrongWayIsAWarningAndNotAnAlarm() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), BODY_AND_FOOD);
        LocalDate monday = AppClock.today().minusWeeks(2).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        startedLongAgo(linkId, "{\"reviewed\":true,\"goalWeight\":70,"
                + "\"services\":{\"nutrition\":false,\"training\":false,\"progress\":true}}");
        for (int day = 0; day < 7; day++) {
            weights.saveEntry(client, WeightEntryDTO.builder().date(monday.minusDays(7 - day)).weight(80.0).build());
            weights.saveEntry(client, WeightEntryDTO.builder().date(monday.plusDays(day)).weight(80.3).build());
        }

        mvc.perform(as(get("/api/coach/clients/week").param("start", monday.toString()), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rows[0].level").value("AMBER"))
                .andExpect(jsonPath("$.rows[0].signals[?(@.reason == 'WEIGHT_UP')].level").value("AMBER"));
    }

    @Test
    void aClientWhoSharesOnlyTrainingShowsNoBodyOrFoodAndANewOneIsGrey() throws Exception {
        String coach = coach();
        String client = user();
        weights.saveEntry(client, WeightEntryDTO.builder().date(AppClock.today().minusDays(3)).weight(70.0).build());
        String linkId = accept(client, invite(coach), TRAINING_ONLY);
        // Started on the Wednesday of the week reviewed. Reviewing the week in progress would not do: on a Monday
        // the link starts the same day as the week and is not «new».
        LocalDate monday = AppClock.today().minusWeeks(1).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        jdbc.update("""
                UPDATE coach_clients SET created_at = ?, setup_started_at = ?, followup_started_at = ? WHERE id = ?::uuid
                """, java.sql.Timestamp.valueOf(monday.plusDays(2).atTime(12, 0)),
                java.sql.Timestamp.valueOf(monday.plusDays(2).atTime(12, 0)),
                java.sql.Timestamp.valueOf(monday.plusDays(2).atTime(12, 0)), linkId);

        mvc.perform(as(get("/api/coach/clients/week").param("start", monday.toString()), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rows[0].linkId").value(linkId))
                .andExpect(jsonPath("$.rows[0].weight").doesNotExist())
                .andExpect(jsonPath("$.rows[0].steps").doesNotExist())
                .andExpect(jsonPath("$.rows[0].food").doesNotExist())
                .andExpect(jsonPath("$.rows[0].level").value("GREY"))
                .andExpect(jsonPath("$.rows[0].signals.length()").value(0));
    }

    @Test
    void trainingWithoutTheServiceIsNotCountedAndHalfAWeekOfWeighInsIsNotJudged() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), "{\"training\":true,\"nutrition\":false,\"body\":true}");
        startedLongAgo(linkId, "{\"reviewed\":false,\"goalWeight\":60,"
                + "\"services\":{\"nutrition\":false,\"training\":false,\"progress\":true}}");
        LocalDate monday = AppClock.today().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        for (int day = 1; day <= 7; day++) {
            weights.saveEntry(client, WeightEntryDTO.builder().date(monday.minusDays(day)).weight(80.0).build());
        }
        weights.saveEntry(client, WeightEntryDTO.builder().date(monday).weight(80.0).build());

        mvc.perform(as(get("/api/coach/clients/week").param("start", monday.toString()), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rows[0].training").doesNotExist())
                .andExpect(jsonPath("$.rows[0].signals[?(@.reason == 'WEIGHT_FLAT')]").isEmpty());
    }

    @Test
    void theLastFullWeekCountsTheIdleDaysAndTheMissedCheckinsToToday() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), BODY_AND_FOOD);
        startedLongAgo(linkId, "{\"reviewed\":true,\"services\":{\"nutrition\":false,\"training\":false,\"progress\":true}}");
        LocalDate today = AppClock.today();
        weights.saveEntry(client, WeightEntryDTO.builder().date(today.minusDays(30)).weight(80.0).build());

        String status = mvc.perform(as(get("/api/coach/clients/status"), coach)).andReturn().getResponse().getContentAsString();
        JsonNode signals = json.readTree(status).get(0).get("signals");
        assertThat(signals.get(0).get("value").asInt()).isEqualTo(30);
        assertThat(signals.get(1).get("value").asInt()).isGreaterThan(2);
        mvc.perform(as(get("/api/coach/clients/week"), coach))
                .andExpect(jsonPath("$.rows[0].signals[?(@.reason == 'NOT_LOGGING')].value").value(30))
                .andExpect(jsonPath("$.rows[0].signals[?(@.reason == 'CHECKIN_MISSING')].value")
                        .value(signals.get(1).get("value").asInt()));

        // An older week keeps the figures of its own end.
        LocalDate older = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(2);
        mvc.perform(as(get("/api/coach/clients/week").param("start", older.toString()), coach))
                .andExpect(jsonPath("$.rows[0].signals[?(@.reason == 'NOT_LOGGING')].value")
                        .value((int) java.time.temporal.ChronoUnit.DAYS.between(today.minusDays(30), older.plusDays(7))))
                .andExpect(jsonPath("$.rows[0].signals[?(@.reason == 'CHECKIN_MISSING')].value").value(1));

        // A new follow-up day starts its count again, but a client of two months is not in their first week.
        jdbc.update("UPDATE coach_clients SET followup_started_at = now() WHERE id = ?::uuid", linkId);
        mvc.perform(as(get("/api/coach/clients/week"), coach))
                .andExpect(jsonPath("$.rows[0].starting").value(false))
                .andExpect(jsonPath("$.rows[0].checkin").doesNotExist());
        jdbc.update("UPDATE coach_clients SET followup_started_at = now() - interval '60 days' WHERE id = ?::uuid", linkId);

        // Once a later one arrives there is nothing left to ask for, whatever the full week lacked.
        LocalDate thisWeek = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        jdbc.update("""
                INSERT INTO checkins (link_id, client_user_id, coach_user_id, week_start, energy, sleep,
                    training_adherence, diet_adherence, answers, submission_status)
                SELECT id, client_user_id, coach_user_id, ?, 4, 4, 4, 4, '[]'::jsonb, 'FINAL'
                FROM coach_clients WHERE id = ?::uuid
                """, thisWeek, linkId);
        mvc.perform(as(get("/api/coach/clients/week"), coach))
                .andExpect(jsonPath("$.rows[0].checkin").value("MISSING"))
                .andExpect(jsonPath("$.rows[0].signals[?(@.reason == 'CHECKIN_MISSING')]").isEmpty());
    }

    @Test
    void theCoachKeepsAPhoneAndNotesWhenTheyWroteOnlyForTheirOwnClients() throws Exception {
        String coach = coach();
        String other = coach();
        String linkId = accept(user(), invite(coach), BODY_AND_FOOD);

        mvc.perform(as(put("/api/coach/clients/{id}/contact", linkId), coach)
                        .contentType("application/json").content("{\"phone\":\"+34 600 11 22 33\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(as(put("/api/coach/clients/{id}/contact", linkId), coach)
                        .contentType("application/json").content("{\"phone\":\"llámame\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(as(post("/api/coach/clients/{id}/contacted", linkId), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.at").exists());
        mvc.perform(as(get("/api/coach/clients/week"), coach))
                .andExpect(jsonPath("$.rows[0].phone").value("+34600112233"))
                .andExpect(jsonPath("$.rows[0].contactedAt").exists());

        mvc.perform(as(post("/api/coach/clients/{id}/contacted", linkId), other)).andExpect(status().isNotFound());
        mvc.perform(as(put("/api/coach/clients/{id}/contact", linkId), other)
                        .contentType("application/json").content("{\"phone\":\"600112233\"}"))
                .andExpect(status().isNotFound());
        mvc.perform(as(get("/api/coach/clients/week"), other))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rows.length()").value(0));
    }

    private void startedLongAgo(String linkId, String setup) {
        jdbc.update("""
                UPDATE coach_clients SET created_at = now() - interval '60 days',
                       setup_started_at = now() - interval '60 days', followup_started_at = now() - interval '60 days',
                       coaching_setup = ?::jsonb
                WHERE id = ?::uuid
                """, setup, linkId);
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
        String email = UUID.randomUUID() + "@week.test";
        users.ensureUserExists(email, "Week Test", null);
        return email;
    }
}
