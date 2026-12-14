package com.ascension.filter;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ascension.TestcontainersConfiguration;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/** The id Heroku puts on a request comes back in the header and in the error body's trace_id. */
@AutoConfigureMockMvc
@SpringBootTest
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class RequestTraceIntegrationTest {
    private static final String ID = "0f1e2d3c-4b5a-4968-8776-655443322110";

    @Autowired MockMvc mvc;

    @Test
    void errorBodyCarriesTheRequestIdOfTheRouter() throws Exception {
        mvc.perform(post("/api/nutrition/ai/food")
                        .with(jwt().jwt(j -> j.subject("trace@example.com").claim("email", "trace@example.com")))
                        .header("X-Request-Id", ID)
                        .contentType("application/json")
                        .content("{\"text\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(header().string("X-Request-Id", ID))
                .andExpect(jsonPath("$.trace_id").value(ID));
    }

    @Test
    void everyResponseGetsAnIdEvenWithoutTheRouter() throws Exception {
        mvc.perform(get("/api/version"))
                .andExpect(header().exists("X-Request-Id"));
    }
}
