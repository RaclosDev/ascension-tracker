package com.ascension.controller;

import com.ascension.TestcontainersConfiguration;
import com.ascension.service.CoachService;
import com.ascension.service.UserService;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.ObjectMapper;

import java.util.UUID;
import java.time.Instant;
import java.time.ZoneId;
import com.ascension.service.CheckinService;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class CoachSetupIntegrationTest {
    private static final String SETUP = """
            {"services":{"training":true,"nutrition":false,"progress":false},
             "goal":"Preparar mi primera competición", "experience":"Dos años", "trainingDays":4,
             "equipment":"Rack y barra", "reviewed":false}
            """;
    private static final String CONSENT = """
            {"training":true,"nutrition":true,"body":true,"editTraining":false,"editNutrition":true}
            """;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired CoachService coaches;
    @Autowired CheckinService checkins;

    private static final String SCHEDULE = """
            {"day":1,"time":"08:30","timeZone":"Pacific/Kiritimati","paused":false}
            """;

    @Test
    void scheduleIsOwnedValidatedAndIncludedInClientViewsAndExport() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach, "{}"));
        for (String stranger : new String[]{coach(), client}) {
            mvc.perform(as(put("/api/coach/clients/{id}/schedule", link), stranger)
                    .contentType("application/json").content(SCHEDULE)).andExpect(status().isNotFound());
        }
        for (String invalid : new String[]{SCHEDULE.replace("\"day\":1", "\"day\":8"),
                SCHEDULE.replace("Pacific/Kiritimati", "Europe/Invalid"), SCHEDULE.replace("08:30", "08:30:01")}) {
            mvc.perform(as(put("/api/coach/clients/{id}/schedule", link), coach)
                    .contentType("application/json").content(invalid)).andExpect(status().isBadRequest());
        }
        mvc.perform(as(put("/api/coach/clients/{id}/schedule", link), coach)
                .contentType("application/json").content(SCHEDULE)).andExpect(status().isOk());
        mvc.perform(as(get("/api/coach/clients/{id}", link), coach))
                .andExpect(jsonPath("$.followup.schedule.timeZone").value("Pacific/Kiritimati"))
                .andExpect(jsonPath("$.permissions.editTraining").value(false));
        assertThat(coaches.exportFor(client).asClient().getFirst().followup().schedule().day()).isEqualTo(1);
        Instant boundary = Instant.parse("2026-11-08T12:00:00Z");
        assertThat(checkins.current(client, UUID.fromString(link), boundary).weekStart()).isEqualTo("2026-11-09");
        mvc.perform(as(post("/api/coach/clients/{id}/end", link), coach)).andExpect(status().isNoContent());
        mvc.perform(as(put("/api/coach/clients/{id}/schedule", link), coach)
                .contentType("application/json").content(SCHEDULE)).andExpect(status().isNotFound());
    }

    @Test
    void pauseRetainsRelationshipAndResumeStartsFreshGracePeriod() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach, "{\"setup\":" + SETUP.replace("\"reviewed\":false", "\"reviewed\":true") + "}"));
        UUID id = UUID.fromString(link);
        jdbc.update("UPDATE coach_clients SET created_at = NOW() - INTERVAL '40 days', setup_started_at = NOW() - INTERVAL '40 days' WHERE id = ?", id);
        mvc.perform(as(get("/api/coach/clients/{id}/status", link), coach)).andExpect(jsonPath("$.signals").isNotEmpty());
        mvc.perform(as(put("/api/coach/clients/{id}/schedule", link), coach).contentType("application/json")
                .content(SCHEDULE.replace("false", "true")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.nextDueAt").doesNotExist());
        mvc.perform(as(get("/api/coach/clients/{id}/status", link), coach)).andExpect(jsonPath("$.signals").isEmpty());
        assertThat(jdbc.queryForObject("SELECT status FROM coach_clients WHERE id = ?", String.class, id)).isEqualTo("ACTIVE");
        mvc.perform(as(put("/api/coach/clients/{id}/schedule", link), coach).contentType("application/json").content(SCHEDULE))
                .andExpect(status().isOk());
        var followup = coaches.exportFor(coach).asCoach().getFirst().followup();
        assertThat(followup.nextDueAt()).isAfterOrEqualTo(followup.startedAt().atZone(ZoneId.of("Pacific/Kiritimati")).plusDays(7).toInstant());
        mvc.perform(as(get("/api/coach/clients/{id}/status", link), coach)).andExpect(jsonPath("$.signals").isEmpty());
        mvc.perform(as(put("/api/coach/clients/{id}/schedule", link), coach).contentType("application/json").content(SCHEDULE))
                .andExpect(status().isOk());
        assertThat(coaches.exportFor(coach).asCoach().getFirst().followup().startedAt()).isEqualTo(followup.startedAt());
    }

    @Test
    void confirmingAnOldIncorporationStartsGraceNow() throws Exception {
        String coach = coach();
        String link = accept(user(), invite(coach, "{\"setup\":" + SETUP + "}"));
        jdbc.update("UPDATE coach_clients SET created_at = NOW() - INTERVAL '40 days', setup_started_at = NOW() - INTERVAL '40 days' WHERE id = ?", UUID.fromString(link));
        mvc.perform(as(put("/api/coach/clients/{id}/setup", link), coach).contentType("application/json")
                .content(SETUP.replace("\"reviewed\":false", "\"reviewed\":true"))).andExpect(status().isOk());
        mvc.perform(as(get("/api/coach/clients/{id}/status", link), coach)).andExpect(jsonPath("$.signals").isEmpty());
    }

    @Test
    void invitationTransfersSetupWithoutGrantingExtraPermissionsAndExportsIt() throws Exception {
        String coach = coach();
        String client = user();
        String token = invite(coach, "{\"setup\":" + SETUP + "}");
        mvc.perform(as(get("/api/coaching/invitations/{token}", token), client))
                .andExpect(status().isOk()).andExpect(jsonPath("$.setup.trainingDays").value(4));
        String link = accept(client, token);
        mvc.perform(as(get("/api/coach/clients"), coach))
                .andExpect(jsonPath("$[0].setup.goal").value("Preparar mi primera competición"))
                .andExpect(jsonPath("$[0].permissions.editTraining").value(false));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM coach_invitations WHERE coaching_setup IS NOT NULL AND accepted_by = (SELECT id FROM users WHERE email = ?)", Integer.class, client)).isZero();
        assertThat(coaches.exportFor(client).asClient().getFirst().setup().trainingDays()).isEqualTo(4);
        mvc.perform(as(put("/api/coach/clients/{id}/setup", link), coach)
                        .contentType("application/json").content(SETUP.replace("false}", "true}")))
                .andExpect(status().isOk());
        mvc.perform(as(get("/api/coach/clients"), coach))
                .andExpect(jsonPath("$[0].permissions.editTraining").value(false));
    }

    @Test
    void legacyLinksStayUnconfiguredAndStartingServiceHasNoRetroactiveAlerts() throws Exception {
        String coach = coach();
        String link = accept(user(), invite(coach, "{}"));
        jdbc.update("UPDATE coach_clients SET created_at = NOW() - INTERVAL '40 days' WHERE id = ?", UUID.fromString(link));
        mvc.perform(as(get("/api/coach/clients"), coach)).andExpect(jsonPath("$[0].setup").doesNotExist());
        mvc.perform(as(get("/api/coach/clients/status"), coach)).andExpect(jsonPath("$[0].signals").isEmpty());
        mvc.perform(as(put("/api/coach/clients/{id}/setup", link), coach).contentType("application/json").content(SETUP))
                .andExpect(status().isOk());
        mvc.perform(as(get("/api/coach/clients/status"), coach))
                .andExpect(jsonPath("$[0].signals").isEmpty());
        jdbc.update("UPDATE coach_clients SET setup_started_at = NOW() - INTERVAL '10 days' WHERE id = ?", UUID.fromString(link));
        mvc.perform(as(get("/api/coach/clients/status"), coach))
                .andExpect(jsonPath("$[0].signals[?(@.reason == 'FEW_FOOD_LOGS')]").isEmpty())
                .andExpect(jsonPath("$[0].signals[?(@.reason == 'NO_NUTRITION_PLAN')]").isEmpty());
    }

    @Test
    void setupCannotBeEditedByAnotherCoachClientOrAfterEndingLink() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach, "{}"));
        for (String stranger : new String[]{coach(), client}) {
            mvc.perform(as(put("/api/coach/clients/{id}/setup", link), stranger).contentType("application/json").content(SETUP))
                    .andExpect(status().isNotFound());
        }
        mvc.perform(as(post("/api/coach/clients/{id}/end", link), coach)).andExpect(status().isNoContent());
        mvc.perform(as(put("/api/coach/clients/{id}/setup", link), coach).contentType("application/json").content(SETUP))
                .andExpect(status().isNotFound());
    }

    @Test
    void directClientLookupIsScopedAndUnavailableAfterRelationshipEnds() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach, "{\"setup\":" + SETUP + "}"));
        mvc.perform(as(get("/api/coach/clients/{id}", link), coach))
                .andExpect(status().isOk()).andExpect(jsonPath("$.linkId").value(link))
                .andExpect(jsonPath("$.setup.trainingDays").value(4));
        mvc.perform(as(get("/api/coach/clients/{id}", link), coach())).andExpect(status().isNotFound());
        mvc.perform(as(get("/api/coach/clients/{id}/status", link), coach))
                .andExpect(status().isOk()).andExpect(jsonPath("$.linkId").value(link));
        mvc.perform(as(get("/api/coach/clients/{id}/status", link), coach())).andExpect(status().isNotFound());
        mvc.perform(as(post("/api/coach/clients/{id}/end", link), coach)).andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coach/clients/{id}", link), coach)).andExpect(status().isNotFound());
        mvc.perform(as(get("/api/coach/clients/{id}/status", link), coach)).andExpect(status().isNotFound());
    }

    @Test
    void rejectsEmptyServicesAndInvalidAvailabilityAndClearsRevokedSetup() throws Exception {
        String coach = coach();
        for (String setup : new String[]{SETUP.replace("\"training\":true", "\"training\":false"), SETUP.replace("\"trainingDays\":4", "\"trainingDays\":8")}) {
            mvc.perform(as(post("/api/coach/invitations"), coach).contentType("application/json").content("{\"setup\":" + setup + "}"))
                    .andExpect(status().isBadRequest());
        }
        String response = mvc.perform(as(post("/api/coach/invitations"), coach).contentType("application/json").content("{\"setup\":" + SETUP + "}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = json.readTree(response).get("id").asString();
        mvc.perform(as(delete("/api/coach/invitations/{id}", id), coach)).andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT coaching_setup::text FROM coach_invitations WHERE id = ?", String.class, UUID.fromString(id))).isNull();
    }

    @Test
    void coachNotesStayWithTheCoachOfAnActiveLink() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach, "{}"));
        String notes = """
                {"pinnedNote":"  Molestia en el hombro derecho  ",
                 "avoidedExercises":[{"exerciseId":"press-militar","name":"Press militar","reason":"Hombro"}]}
                """;
        mvc.perform(as(get("/api/coach/clients/{id}", link), coach))
                .andExpect(jsonPath("$.notes.pinnedNote").doesNotExist())
                .andExpect(jsonPath("$.notes.avoidedExercises").isEmpty());
        for (String stranger : new String[]{coach(), client}) {
            mvc.perform(as(put("/api/coach/clients/{id}/notes", link), stranger)
                    .contentType("application/json").content(notes)).andExpect(status().isNotFound());
        }
        for (String invalid : new String[]{"{\"pinnedNote\":\"" + "x".repeat(601) + "\"}",
                "{\"avoidedExercises\":[{\"exerciseId\":\" \"}]}"}) {
            mvc.perform(as(put("/api/coach/clients/{id}/notes", link), coach)
                    .contentType("application/json").content(invalid)).andExpect(status().isBadRequest());
        }
        mvc.perform(as(put("/api/coach/clients/{id}/notes", link), coach).contentType("application/json").content(notes))
                .andExpect(status().isOk()).andExpect(jsonPath("$.pinnedNote").value("Molestia en el hombro derecho"));
        mvc.perform(as(get("/api/coach/clients/{id}", link), coach))
                .andExpect(jsonPath("$.notes.pinnedNote").value("Molestia en el hombro derecho"))
                .andExpect(jsonPath("$.notes.avoidedExercises[0].exerciseId").value("press-militar"));
        String mine = mvc.perform(as(get("/api/coaching/coaches"), client)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(mine).doesNotContain("hombro").doesNotContain("press-militar");
        assertThat(json.writeValueAsString(coaches.exportFor(client))).doesNotContain("hombro");
        mvc.perform(as(put("/api/coach/clients/{id}/notes", link), coach).contentType("application/json").content("{\"pinnedNote\":\" \"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.pinnedNote").doesNotExist());
        mvc.perform(as(post("/api/coach/clients/{id}/end", link), coach)).andExpect(status().isNoContent());
        mvc.perform(as(put("/api/coach/clients/{id}/notes", link), coach)
                .contentType("application/json").content(notes)).andExpect(status().isNotFound());
    }

    @Test
    void anAgreedGoalTheOtherWayCountsFromTheWeightOfThatDay() throws Exception {
        String coach = coach();
        String client = user();
        mvc.perform(as(put("/api/settings"), client).contentType("application/json").content("""
                {"startWeight":72,"goalWeight":78,"weeklyGoal":0.5,"kcal":2000,"startDate":"2026-01-01"}
                """)).andExpect(status().isOk());
        jdbc.update("UPDATE weight_entries SET weight = 80.4 WHERE user_email = ?", client);
        String token = invite(coach, "{\"setup\":" + goal(74.5) + "}");
        String link = accept(client, token);
        progress(link, coach, 0);
        mvc.perform(as(get("/api/coaching/coaches"), client)).andExpect(jsonPath("$[0].setup.goalStart").value(80.4));

        // Two kilos later, saving something else does not start it over, whatever start is sent.
        jdbc.update("UPDATE weight_entries SET weight = 78.4 WHERE user_email = ?", client);
        save(link, coach, goal(74.5).replace("}}", "},\"goalStart\":60}"));
        progress(link, coach, 33.9);
        // The same way as the athlete's own start, it counts from there.
        save(link, coach, goal(84.8));
        progress(link, coach, 50);
        mvc.perform(as(get("/api/coaching/coaches"), client)).andExpect(jsonPath("$[0].setup.goalStart").doesNotExist());
    }

    private static String goal(double kg) {
        return "{\"goalWeight\":" + kg + ",\"reviewed\":true,\"services\":{\"training\":true,\"nutrition\":true,\"progress\":true}}";
    }
    private void save(String link, String coach, String setup) throws Exception {
        mvc.perform(as(put("/api/coach/clients/{id}/setup", link), coach).contentType("application/json").content(setup))
                .andExpect(status().isOk());
    }
    private void progress(String link, String coach, double expected) throws Exception {
        mvc.perform(as(get("/api/coach/clients/{id}/weights/dashboard", link), coach))
                .andExpect(status().isOk()).andExpect(jsonPath("$.progress").value(expected));
    }

    private String invite(String coach, String body) throws Exception {
        return json.readTree(mvc.perform(as(post("/api/coach/invitations"), coach).contentType("application/json").content(body))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("token").asString();
    }
    private String accept(String client, String token) throws Exception {
        return json.readTree(mvc.perform(as(post("/api/coaching/invitations/{token}/accept", token), client).contentType("application/json").content(CONSENT))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("linkId").asString();
    }
    private String coach() throws Exception {
        String email = user();
        mvc.perform(as(post("/api/coach/profile"), email)).andExpect(status().isOk());
        return email;
    }
    private String user() {
        String email = UUID.randomUUID() + "@setup.test";
        users.ensureUserExists(email, "Setup Test", null);
        return email;
    }
    private MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request, String email) {
        return request.with(jwt().jwt(j -> j.subject(email).claim("email", email)));
    }
}
