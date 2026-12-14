package com.ascension.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

/**
 * One id per request, shared by the logs, the response and the error bodies.
 *
 * <p>The id is Heroku's {@code X-Request-Id} when the router sends a valid one (so a line in the app log
 * matches the router's line), otherwise a new UUID. It goes into the MDC as {@code trace_id} (every log
 * line written during the request carries it), into the {@code X-Request-Id} response header and into
 * the {@code trace_id} of error responses ({@link #currentId()}).
 *
 * <p>Requests slower than {@code app.trace.slow-request-ms} leave one line with method, route template,
 * status and duration. The route is the controller's pattern ({@code /api/coach/clients/{id}}), never the
 * real path, so no ids, emails or search terms reach the log.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestTraceFilter extends OncePerRequestFilter {
    public static final String HEADER = "X-Request-Id";
    public static final String MDC_KEY = "trace_id";
    static final String SLOW_LOGGER = "com.ascension.http.slow";
    /** Heroku accepts 20-200 characters of this set; anything else could forge log lines. */
    private static final Pattern VALID_ID = Pattern.compile("[A-Za-z0-9+/=_.:-]{8,200}");
    private static final Logger slow = LoggerFactory.getLogger(SLOW_LOGGER);

    private final long slowThresholdMs;

    public RequestTraceFilter(@Value("${app.trace.slow-request-ms:500}") long slowThresholdMs) {
        this.slowThresholdMs = slowThresholdMs;
    }

    /** The current request's id, or a fresh one outside a request (scheduled tasks, tests). */
    public static String currentId() {
        String id = MDC.get(MDC_KEY);
        return id != null ? id : UUID.randomUUID().toString();
    }

    static String idFor(String incoming) {
        return incoming != null && VALID_ID.matcher(incoming).matches() ? incoming : UUID.randomUUID().toString();
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String id = idFor(request.getHeader(HEADER));
        MDC.put(MDC_KEY, id);
        response.setHeader(HEADER, id);
        long started = System.nanoTime();
        boolean failed = true;
        try {
            chain.doFilter(request, response);
            failed = false;
        } finally {
            long elapsedMs = (System.nanoTime() - started) / 1_000_000;
            if (elapsedMs > slowThresholdMs) {
                int status = failed ? 500 : response.getStatus();
                slow.warn("slow_request method={} route={} status={} duration_ms={}",
                        request.getMethod(), route(request), status, elapsedMs);
            }
            MDC.remove(MDC_KEY);
        }
    }

    /** The matched controller pattern; requests no controller took are grouped as "unmatched". */
    static String route(HttpServletRequest request) {
        Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        return pattern instanceof String template && !template.isBlank() ? template : "unmatched";
    }
}
