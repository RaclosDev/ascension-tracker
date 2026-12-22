package com.ascension.controller;

import com.ascension.TestcontainersConfiguration;
import com.ascension.service.UserService;
import com.ascension.support.DisabledIfDockerUnavailable;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class CoachPowerliftingIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired ObjectMapper json;
    private static final String EDIT = "{\"training\":true,\"nutrition\":false,\"body\":false,\"editTraining\":true}";
    private static final String PROFILE = """
            {"expectedVersion":0,"profile":{"enabled":true,"equipment":"CLASSIC","federation":"IPF",
            "trainingMax":{"squat":180,"bench":100,"deadlift":220},"notes":"Preparar el bloque",
            "marks":[{"id":"00000000-0000-0000-0000-000000000001","lift":"SQUAT","kg":190,
            "date":"2026-01-01","context":"COMPETITION","reference":"Campeonato"}]}}
            """;

    @Test
    void versionsProfileExportsBothRolesAndCascadesOnAccountDeletion() throws Exception {
        String coach = coach();
        String client = user();
        String link = link(coach, client);
        String path = "/api/coach/clients/" + link + "/powerlifting";
        mvc.perform(as(get(path), coach)).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(0));
        mvc.perform(as(put(path), coach).contentType("application/json").content(PROFILE))
                .andExpect(status().isOk()).andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.profile.trainingMax.squat").value(180));
        mvc.perform(as(put(path), coach).contentType("application/json").content(PROFILE))
                .andExpect(status().isConflict());
        mvc.perform(as(put(path), coach).contentType("application/json")
                        .content(PROFILE.replace("\"expectedVersion\":0", "\"expectedVersion\":1").replace("180", "185")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.version").value(2));
        for (String email : new String[]{coach, client}) {
            mvc.perform(as(get("/api/user/export"), email)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.powerlifting[0].profile.trainingMax.squat").value(185));
        }
        jdbc.update("DELETE FROM users WHERE email = ?", client);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM coach_powerlifting_profiles WHERE link_id = ?::uuid", Integer.class, link)).isZero();
    }

    @Test
    void rejectsForeignReadOnlyRevokedEndedAndInvalidData() throws Exception {
        String coach = coach();
        String client = user();
        String link = link(coach, client);
        String path = "/api/coach/clients/" + link + "/powerlifting";
        mvc.perform(as(get(path), coach())).andExpect(status().isNotFound());
        mvc.perform(as(put(path), coach).contentType("application/json").content(PROFILE.replace("180", "-1")))
                .andExpect(status().isBadRequest());
        mvc.perform(as(put(path), coach).contentType("application/json").content(PROFILE.replace("2026-01-01", "2099-01-01")))
                .andExpect(status().isBadRequest());
        mvc.perform(as(patch("/api/coaching/coaches/" + link), client).contentType("application/json")
                        .content(EDIT.replace("\"editTraining\":true", "\"editTraining\":false")))
                .andExpect(status().isNoContent());
        mvc.perform(as(get(path), coach)).andExpect(status().isOk());
        mvc.perform(as(put(path), coach).contentType("application/json").content(PROFILE)).andExpect(status().isForbidden());
        mvc.perform(as(patch("/api/coaching/coaches/" + link), client).contentType("application/json")
                        .content("{\"training\":false,\"nutrition\":true,\"body\":false,\"editTraining\":false}"))
                .andExpect(status().isNoContent());
        mvc.perform(as(get(path), coach)).andExpect(status().isForbidden());
        mvc.perform(as(post("/api/coach/clients/" + link + "/end"), coach)).andExpect(status().isNoContent());
        mvc.perform(as(get(path), coach)).andExpect(status().isNotFound());
    }

    @Test
    void athleteReadsOwnBestMarksWithoutTheCoachReference() throws Exception {
        String coach = coach();
        String client = user();
        String link = link(coach, client);
        String path = "/api/coach/clients/" + link + "/powerlifting";
        mvc.perform(as(get("/api/coaching/powerlifting/marks"), client))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        String twoSquats = PROFILE.replace("\"reference\":\"Campeonato\"}]",
                "\"reference\":\"Campeonato\"},{\"id\":\"00000000-0000-0000-0000-000000000002\","
                        + "\"lift\":\"SQUAT\",\"kg\":182.5,\"date\":\"2026-02-01\",\"context\":\"TRAINING\","
                        + "\"reference\":\"Nota privada\"}]");
        mvc.perform(as(put(path), coach).contentType("application/json").content(twoSquats))
                .andExpect(status().isOk());
        mvc.perform(as(get("/api/coaching/powerlifting/marks"), client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].lift").value("SQUAT"))
                .andExpect(jsonPath("$[0].kg").value(190))
                .andExpect(jsonPath("$[0].context").value("COMPETITION"))
                .andExpect(jsonPath("$[0].reference").doesNotExist());
        // Someone else's athlete sees none of it.
        mvc.perform(as(get("/api/coaching/powerlifting/marks"), user()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        // A profile switched off is not shown to the athlete either.
        mvc.perform(as(put(path), coach).contentType("application/json")
                        .content(twoSquats.replace("\"expectedVersion\":0", "\"expectedVersion\":1")
                                .replace("\"enabled\":true", "\"enabled\":false")))
                .andExpect(status().isOk());
        mvc.perform(as(get("/api/coaching/powerlifting/marks"), client))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
    }

    private String user() {
        String email = UUID.randomUUID() + "@power.test";
        users.ensureUserExists(email, "Power Test", null);
        return email;
    }

    @Test
    void storesCompetitionBlocksAndAttemptsWithVersionPermissionsAndExport() throws Exception {
        String coach = coach();
        String client = user();
        String link = link(coach, client);
        String path = "/api/coach/clients/" + link + "/powerlifting/meets";
        String attempts = java.util.stream.Stream.of("SQUAT", "BENCH", "DEADLIFT")
                .flatMap(lift -> java.util.stream.IntStream.rangeClosed(1, 3).mapToObj(number ->
                        "{\"lift\":\"" + lift + "\",\"number\":" + number + ",\"plannedKg\":100,\"result\":\"PENDING\",\"recordAttempt\":false}"))
                .collect(java.util.stream.Collectors.joining(","));
        String request = """
                {"expectedVersion":0,"content":{"name":"Campeonato","date":"2027-06-01","equipment":"CLASSIC",
                "federation":"IPF","category":"Open","rules":"IPF_2026","targetTotal":500,"notes":"Preparación",
                "archived":false,"blocks":[{"id":"00000000-0000-0000-0000-000000000001","name":"Base",
                "start":"2027-01-01","end":"2027-02-01","goal":"Técnica"}],"attempts":[%s]}}
                """.formatted(attempts);
        mvc.perform(as(post(path), coach).contentType("application/json")
                .content(request.replace("2027-02-01", "2027-07-01"))).andExpect(status().isBadRequest());
        mvc.perform(as(post(path), coach).contentType("application/json")
                .content(request.replace("PENDING", "VALID"))).andExpect(status().isBadRequest());
        String id = json.readTree(mvc.perform(as(post(path), coach).contentType("application/json").content(request))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.content.attempts.length()").value(9))
                .andReturn().getResponse().getContentAsString()).get("id").asString();
        mvc.perform(as(put(path + "/" + id), coach).contentType("application/json").content(request))
                .andExpect(status().isConflict());
        mvc.perform(as(put(path + "/" + id), coach).contentType("application/json")
                .content(request.replace("\"expectedVersion\":0", "\"expectedVersion\":1").replace("\"archived\":false", "\"archived\":true")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.version").value(2));
        // The archived one leaves the day free; a second active meet that day is refused, and a mistake can be deleted.
        String second = json.readTree(mvc.perform(as(post(path), coach).contentType("application/json").content(request))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asString();
        mvc.perform(as(post(path), coach).contentType("application/json").content(request))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value(org.hamcrest.Matchers.containsString("Campeonato")));
        mvc.perform(as(delete(path + "/" + second), client)).andExpect(status().isNotFound());
        mvc.perform(as(delete(path + "/" + second), coach)).andExpect(status().isNoContent());
        mvc.perform(as(delete(path + "/" + second), coach)).andExpect(status().isNotFound());
        String otherLink = link(coach, user());
        mvc.perform(as(put("/api/coach/clients/" + otherLink + "/powerlifting/meets/" + id), coach)
                .contentType("application/json").content(request)).andExpect(status().isNotFound());
        mvc.perform(as(get(path), coach())).andExpect(status().isNotFound());
        for (String email : new String[]{coach, client}) {
            mvc.perform(as(get("/api/user/export"), email)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.powerliftingMeets[0].content.archived").value(true));
        }
        mvc.perform(as(patch("/api/coaching/coaches/" + link), client).contentType("application/json")
                        .content(EDIT.replace("\"editTraining\":true", "\"editTraining\":false")))
                .andExpect(status().isNoContent());
        mvc.perform(as(get(path), coach)).andExpect(status().isOk());
        mvc.perform(as(post(path), coach).contentType("application/json").content(request)).andExpect(status().isForbidden());
        jdbc.update("DELETE FROM users WHERE email = ?", coach);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM coach_powerlifting_meets WHERE id = ?::uuid", Integer.class, id)).isZero();
    }
    private String coach() throws Exception {
        String email = user();
        mvc.perform(as(post("/api/coach/profile"), email)).andExpect(status().isOk());
        return email;
    }
    private String link(String coach, String client) throws Exception {
        String token = json.readTree(mvc.perform(as(post("/api/coach/invitations"), coach))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("token").asString();
        return json.readTree(mvc.perform(as(post("/api/coaching/invitations/" + token + "/accept"), client)
                .contentType("application/json").content(EDIT)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString()).get("linkId").asString();
    }
    private MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request, String email) {
        return request.with(jwt().jwt(j -> j.subject(email).claim("email", email)
                .claim("auth_time", java.time.Instant.now().getEpochSecond())));
    }
}
