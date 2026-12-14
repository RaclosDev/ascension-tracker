package com.ascension.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.ascension.TestcontainersConfiguration;
import com.ascension.service.ai.GeminiApiClient;
import com.ascension.support.DisabledIfDockerUnavailable;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * Problem 14 of the performance audit: an idempotent AI request used to keep its pooled connection
 * (plus a second one for the quota) while Gemini answered. With a pool of two connections and more
 * AI calls parked on a slow fake Gemini than connections, other requests must still get one.
 */
@AutoConfigureMockMvc
@SpringBootTest(properties = {
        "spring.datasource.hikari.maximum-pool-size=2",
        "spring.datasource.hikari.minimum-idle=2",
        "spring.datasource.hikari.connection-timeout=1500"
})
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class AiIdempotencyPoolIntegrationTest {
    private static final String FOOD = "{\"name\":\"Avena\",\"brand\":\"\",\"kcalPer100g\":370,\"proteinPer100g\":13,\"carbsPer100g\":60,\"fatPer100g\":7}";
    private static final int PARKED = 4;

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @MockitoBean GeminiApiClient gemini;

    private String user() {
        String email = UUID.randomUUID() + "@ai-pool.test";
        users.ensureUserExists(email, "Pool", null);
        return email;
    }

    private MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request, String email) {
        return request.with(jwt().jwt(j -> j.subject(email).claim("email", email)));
    }

    private MockHttpServletResponse aiFood(String email, String key) throws Exception {
        return mvc.perform(as(post("/api/nutrition/ai/food"), email)
                        .header("Idempotency-Key", key)
                        .contentType("application/json")
                        .content("{\"text\":\"avena\"}"))
                .andReturn().getResponse();
    }

    @Test
    void slowAiCallsDoNotStarveThePoolAndRetriesReplayTheStoredResponse() throws Exception {
        CountDownLatch inside = new CountDownLatch(PARKED);
        CountDownLatch release = new CountDownLatch(1);
        when(gemini.getActiveModelName()).thenReturn("fake");
        when(gemini.executePrompt(anyString())).thenAnswer(call -> {
            inside.countDown();
            assertThat(release.await(30, TimeUnit.SECONDS)).isTrue();
            return FOOD;
        });

        List<String> emails = new ArrayList<>();
        for (int i = 0; i < PARKED; i++) emails.add(user());
        ExecutorService pool = Executors.newFixedThreadPool(PARKED + 1);
        try {
            List<Future<MockHttpServletResponse>> calls = new ArrayList<>();
            for (int i = 0; i < PARKED; i++) {
                String email = emails.get(i);
                calls.add(pool.submit(() -> aiFood(email, "intent-1")));
            }
            assertThat(inside.await(15, TimeUnit.SECONDS)).as("every AI call reached the fake Gemini").isTrue();

            // Twice as many AI calls as connections are waiting on Gemini: the rest of the app still works.
            long started = System.nanoTime();
            var settings = mvc.perform(as(get("/api/settings"), emails.getFirst())).andReturn().getResponse();
            assertThat(settings.getStatus()).isBetween(200, 299);
            assertThat(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)).isLessThan(1500);

            // A retry of an AI call still in flight waits for it, without a connection, instead of calling Gemini again.
            String retried = emails.getFirst();
            Future<MockHttpServletResponse> retry = pool.submit(() -> aiFood(retried, "intent-1"));
            Thread.sleep(500);
            assertThat(retry.isDone()).isFalse();

            release.countDown();
            List<String> bodies = new ArrayList<>();
            for (var call : calls) {
                var response = call.get(20, TimeUnit.SECONDS);
                assertThat(response.getStatus()).isEqualTo(200);
                bodies.add(response.getContentAsString());
            }
            var replay = retry.get(20, TimeUnit.SECONDS);
            assertThat(replay.getStatus()).isEqualTo(200);
            assertThat(replay.getContentAsString()).isEqualTo(bodies.getFirst());
        } finally {
            release.countDown();
            pool.shutdownNow();
        }

        verify(gemini, times(PARKED)).executePrompt(anyString());
        for (String email : emails) {
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM saved_foods WHERE user_email = ?", Integer.class, email)).isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT response_status FROM idempotent_requests WHERE user_email = ?", Integer.class, email)).isEqualTo(200);
        }
    }

    @Test
    void failedAiCallDropsTheClaimSoTheRetryRunsAgain() throws Exception {
        String email = user();
        when(gemini.getActiveModelName()).thenReturn("fake");
        when(gemini.executePrompt(anyString())).thenReturn("not json").thenReturn(FOOD);

        assertThat(aiFood(email, "retry-me").getStatus()).isGreaterThanOrEqualTo(400);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM idempotent_requests WHERE user_email = ?", Integer.class, email)).isZero();

        assertThat(aiFood(email, "retry-me").getStatus()).isEqualTo(200);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM saved_foods WHERE user_email = ?", Integer.class, email)).isEqualTo(1);
    }

    @Test
    void abandonedClaimIsTakenOverAfterTheLease() throws Exception {
        String email = user();
        when(gemini.getActiveModelName()).thenReturn("fake");
        when(gemini.executePrompt(anyString())).thenReturn(FOOD);
        String body = "{\"text\":\"avena\"}";
        // Same hash the filter computes: path, query string (none) and body.
        var digest = java.security.MessageDigest.getInstance("SHA-256");
        String hash = java.util.HexFormat.of().formatHex(digest.digest(("/api/nutrition/ai/food?null\n" + body).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        jdbc.update("INSERT INTO idempotent_requests(user_email, request_key, request_hash, created_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP - INTERVAL '10 minutes')",
                email, "orphan", hash);

        assertThat(aiFood(email, "orphan").getStatus()).isEqualTo(200);
        assertThat(jdbc.queryForObject("SELECT response_status FROM idempotent_requests WHERE user_email = ? AND request_key = 'orphan'", Integer.class, email)).isEqualTo(200);
    }
}
