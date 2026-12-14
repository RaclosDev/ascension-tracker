package com.ascension.filter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import jakarta.servlet.ServletException;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.servlet.HandlerMapping;

/** Point 18 of the performance audit: an id per request and a line for every slow one. */
class RequestTraceFilterTest {
    private final ListAppender<ILoggingEvent> appender = new ListAppender<>();
    private final Logger slowLog = (Logger) LoggerFactory.getLogger(RequestTraceFilter.SLOW_LOGGER);

    @BeforeEach
    void capture() {
        appender.start();
        slowLog.addAppender(appender);
    }

    @AfterEach
    void release() {
        slowLog.detachAppender(appender);
        MDC.clear();
    }

    private static MockHttpServletRequest request(String path) {
        return new MockHttpServletRequest("GET", path);
    }

    @Test
    void usesHerokusRequestIdForTheMdcAndTheResponseAndCleansUp() throws Exception {
        var request = request("/api/settings");
        request.addHeader("X-Request-Id", "5a4b3c2d-1e0f-4a1b-9c8d-7e6f5a4b3c2d");
        var response = new MockHttpServletResponse();
        AtomicReference<String> seen = new AtomicReference<>();

        new RequestTraceFilter(500).doFilter(request, response, (req, res) -> seen.set(MDC.get("trace_id")));

        assertThat(seen.get()).isEqualTo("5a4b3c2d-1e0f-4a1b-9c8d-7e6f5a4b3c2d");
        assertThat(response.getHeader("X-Request-Id")).isEqualTo(seen.get());
        assertThat(MDC.get("trace_id")).isNull();
    }

    @Test
    void replacesMissingOrForgedIdsWithAFreshOne() {
        assertThat(RequestTraceFilter.idFor(null)).hasSize(36);
        assertThat(RequestTraceFilter.idFor("abc")).hasSize(36);
        String forged = "abcdefgh\n2026-12-14 ERROR fake line";
        assertThat(RequestTraceFilter.idFor(forged)).isNotEqualTo(forged).hasSize(36);
        assertThat(RequestTraceFilter.currentId()).as("outside a request").hasSize(36);
    }

    @Test
    void slowRequestLeavesOneLineWithTheRouteTemplateAndNoPersonalData() throws Exception {
        var request = request("/api/coach/clients/atleta@example.com/checkins");
        var response = new MockHttpServletResponse();
        new RequestTraceFilter(0).doFilter(request, response, (req, res) -> {
            req.setAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE, "/api/coach/clients/{clientId}/checkins");
            ((MockHttpServletResponse) res).setStatus(200);
            sleep();
        });

        assertThat(appender.list).hasSize(1);
        String line = appender.list.getFirst().getFormattedMessage();
        assertThat(line).startsWith("slow_request method=GET route=/api/coach/clients/{clientId}/checkins status=200 duration_ms=");
        assertThat(line).doesNotContain("example.com");
        assertThat(appender.list.getFirst().getMDCPropertyMap()).containsKey("trace_id");
    }

    @Test
    void unmatchedPathsAreNotLoggedVerbatimAndFailuresCountAs500() {
        var request = request("/api/search?q=private");
        assertThatThrownBy(() -> new RequestTraceFilter(0).doFilter(request, new MockHttpServletResponse(), (req, res) -> {
            sleep();
            throw new ServletException("boom");
        })).isInstanceOf(ServletException.class);

        assertThat(appender.list).hasSize(1);
        assertThat(appender.list.getFirst().getFormattedMessage()).contains("route=unmatched status=500").doesNotContain("private");
    }

    @Test
    void fastRequestsLeaveNoLine() throws Exception {
        new RequestTraceFilter(60_000).doFilter(request("/api/settings"), new MockHttpServletResponse(), (req, res) -> { });
        assertThat(appender.list).isEmpty();
    }

    private static void sleep() {
        try {
            Thread.sleep(5);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
