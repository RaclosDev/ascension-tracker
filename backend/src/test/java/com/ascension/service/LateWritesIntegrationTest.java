package com.ascension.service;

import com.ascension.TestcontainersConfiguration;
import com.ascension.support.DisabledIfDockerUnavailable;
import com.jayway.jsonpath.JsonPath;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/** What a phone sends after hours without a network, against what another device wrote meanwhile. */
@AutoConfigureMockMvc
@SpringBootTest
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class LateWritesIntegrationTest {
    private static final String DAY = "2026-12-20";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;

    private String user() {
        String email = UUID.randomUUID() + "@late.test";
        users.ensureUserExists(email, "Late", null);
        return email;
    }

    private MockHttpServletResponse send(String email, HttpMethod method, String url, String body, String key) throws Exception {
        var request = request(method, url).with(jwt().jwt(j -> j.subject(email).claim("email", email)))
                .contentType("application/json").content(body);
        if (key != null) request.header("Idempotency-Key", key);
        return mvc.perform(request).andReturn().getResponse();
    }

    @ParameterizedTest(name = "{0}: written {1} s ago, then {2} {3} s ago -> {4}")
    @CsvSource({
            // The newest by when it was written stays, whatever the order of arrival.
            "weights, 0,    POST,   3600, 70",
            "weights, 3600, POST,   0,    80",
            "weights, 3600, POST,   1800, 80",
            "weights, 0,    DELETE, 3600, 70",
            "weights, 3600, DELETE, 1800, ",
            "steps,   0,    POST,   3600, 70",
            "steps,   3600, POST,   1800, 80",
            "steps,   0,    DELETE, 3600, 70",
            "steps,   3600, DELETE, 0, ",
            // A clock gone mad: neither the future nor before there were phones.
            "weights, 0,    POST,   -99999, 80",
            "weights, 0,    POST,   9223372036854775807, 70",
    })
    void theLastOneWrittenStays(String metric, long firstAgo, String then, long thenAgo, Double left) throws Exception {
        String email = user();
        String field = metric.equals("weights") ? "weight" : "steps";
        String body = "{\"date\":\"" + DAY + "\",\"" + field + "\":%s}";
        assertThat(send(email, HttpMethod.POST, "/api/" + metric + "?ago=" + firstAgo, body.formatted(70), null).getStatus()).isEqualTo(200);
        String url = "/api/" + metric + (then.equals("DELETE") ? "/" + DAY : "") + "?ago=" + thenAgo;
        assertThat(send(email, HttpMethod.valueOf(then), url, body.formatted(80), null).getStatus()).isBetween(200, 204);
        var values = jdbc.queryForList("SELECT " + field + " FROM " + (metric.equals("weights") ? "weight_entries" : "steps_entries")
                + " WHERE user_email = ?", Double.class, email);
        if (left == null) assertThat(values).isEmpty();
        else assertThat(values).containsExactly(left);
    }

    @Test
    void aFoodSentAgainIsOneAndItsLateCorrectionDoesNotReplaceANewerOne() throws Exception {
        String email = user();
        String food = "{\"date\":\"" + DAY + "\",\"mealIndex\":0,\"product\":\"Avena\",\"quantity\":%s,\"kcal\":100,\"clientKey\":\"food:1\"}";
        String first = send(email, HttpMethod.POST, "/api/nutrition/logs", food.formatted(40), "food:1").getContentAsString();
        String url = "/api/nutrition/logs/" + JsonPath.read(first, "$.id");
        assertThat(send(email, HttpMethod.PUT, url, food.formatted(60), null).getStatus()).isEqualTo(200);
        // The phone never got its answer: it repeats the food and then its correction, made an hour ago.
        assertThat(send(email, HttpMethod.POST, "/api/nutrition/logs", food.formatted(40), "food:1").getContentAsString()).isEqualTo(first);
        String kept = send(email, HttpMethod.PUT, url + "?ago=3600", food.formatted(50), null).getContentAsString();
        assertThat(JsonPath.<Number>read(kept, "$.quantity").doubleValue()).isEqualTo(60);
        send(email, HttpMethod.DELETE, url + "?ago=3600", "", null);
        assertThat(jdbc.queryForList("SELECT quantity FROM food_logs WHERE user_email = ?", Double.class, email)).containsExactly(60.0);
        // Deleted for good, the repeat does not bring it back.
        send(email, HttpMethod.DELETE, url, "", null);
        assertThat(send(email, HttpMethod.POST, "/api/nutrition/logs", food.formatted(40), "food:1").getStatus()).isEqualTo(200);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM food_logs WHERE user_email = ?", Integer.class, email)).isZero();
    }

    @Test
    void aSessionSentAgainWithOtherContentIsStillOneWorkout() throws Exception {
        String email = user();
        String session = "{\"name\":\"%s\",\"startedAt\":1760000000000,\"finishedAt\":1760000060000,\"exercises\":[],\"clientSessionId\":\"s1\"}";
        for (String name : new String[] {"Torso", "Torso A"})
            assertThat(send(email, HttpMethod.POST, "/api/workouts", session.formatted(name), "workout:s1:" + name.length()).getStatus()).isEqualTo(200);
        // The same session of another account is another one.
        String other = user();
        assertThat(send(other, HttpMethod.POST, "/api/workouts", session.formatted("Torso"), "workout:s1:5").getStatus()).isEqualTo(200);
        assertThat(jdbc.queryForList("SELECT name FROM workouts WHERE user_email = ?", String.class, email)).containsExactly("Torso A");
        assertThat(jdbc.queryForList("SELECT name FROM workouts WHERE user_email = ?", String.class, other)).containsExactly("Torso");
    }
}
