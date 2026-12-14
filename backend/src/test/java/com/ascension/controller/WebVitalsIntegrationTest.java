package com.ascension.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.ascension.TestcontainersConfiguration;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/** The beacon arrives without a session, as plain text, and only leaves a log line. */
@AutoConfigureMockMvc
@SpringBootTest
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class WebVitalsIntegrationTest {
    private static final String BEACON = "{\"metrics\":[{\"name\":\"LCP\",\"value\":2100,\"rating\":\"good\",\"route\":\"/login\",\"nav\":\"navigate\",\"device\":\"mobile\"}]}";

    @Autowired MockMvc mvc;
    private final ListAppender<ILoggingEvent> appender = new ListAppender<>();
    private final Logger log = (Logger) LoggerFactory.getLogger(WebVitalsController.LOGGER);

    @BeforeEach
    void capture() {
        appender.start();
        log.addAppender(appender);
    }

    @AfterEach
    void release() {
        log.detachAppender(appender);
    }

    @Test
    void anonymousPlainTextBeaconIsLoggedAndAnsweredWithNoContent() throws Exception {
        mvc.perform(post("/api/vitals").header("X-Forwarded-For", "203.0.113.10")
                        .contentType("text/plain;charset=UTF-8").content(BEACON))
                .andExpect(status().isNoContent());
        assertThat(appender.list).extracting(ILoggingEvent::getFormattedMessage)
                .containsExactly("web_vital name=LCP route=/login value=2100 rating=good nav=navigate device=mobile");
    }

    @Test
    void oversizedBodyIsRefused() throws Exception {
        mvc.perform(post("/api/vitals").header("X-Forwarded-For", "203.0.113.11")
                        .contentType("text/plain").content("x".repeat(WebVitalsController.MAX_BODY_BYTES + 1)))
                .andExpect(status().isPayloadTooLarge());
        assertThat(appender.list).isEmpty();
    }

    @Test
    void floodsFromOneAddressAreRateLimited() throws Exception {
        int accepted = 0;
        int limited = 0;
        for (int i = 0; i < 20; i++) {
            int code = mvc.perform(post("/api/vitals").header("X-Forwarded-For", "203.0.113.12")
                    .contentType("text/plain").content(BEACON)).andReturn().getResponse().getStatus();
            if (code == 204) accepted++;
            if (code == 429) limited++;
        }
        assertThat(accepted).isEqualTo(12);
        assertThat(limited).isEqualTo(8);
    }
}
