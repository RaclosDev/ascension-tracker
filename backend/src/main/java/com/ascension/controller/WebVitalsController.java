package com.ascension.controller;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Core Web Vitals from real visits (point 30 of the performance audit), sent by the browser with
 * {@code navigator.sendBeacon} (frontend/src/lib/vitals).
 *
 * <p>Nothing is stored and nothing identifies the visitor: the endpoint needs no session, reads no
 * cookie and keeps no IP. Each valid metric becomes one log line
 * {@code web_vital name=LCP route=/login value=2900 rating=needs-improvement nav=navigate device=mobile}
 * that a log search can group by route and metric (percentiles per day). The body is plain text so the
 * beacon is a CORS "simple" request; it is parsed as JSON here. Rate limited per IP ("vitals" group).
 */
@RestController
@RequestMapping("/api/vitals")
public class WebVitalsController {
    static final String LOGGER = "com.ascension.vitals";
    static final int MAX_BODY_BYTES = 4096;
    static final int MAX_METRICS = 10;
    private static final Logger vitals = LoggerFactory.getLogger(LOGGER);
    private static final Set<String> NAMES = Set.of("LCP", "INP", "CLS");
    private static final Set<String> RATINGS = Set.of("good", "needs-improvement", "poor");
    private static final Set<String> NAVIGATIONS = Set.of("navigate", "reload", "back-forward", "back-forward-cache", "prerender", "restore");
    private static final Set<String> DEVICES = Set.of("mobile", "desktop");
    private static final Pattern WORD = Pattern.compile("[a-z][a-z-]{0,39}");

    private final ObjectMapper mapper;

    public WebVitalsController(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    record Metric(String name, String route, double value, String rating, String navigation, String device) {
        String line() {
            String shown = "CLS".equals(name) ? String.format(Locale.ROOT, "%.4f", value) : String.valueOf(Math.round(value));
            return "web_vital name=" + name + " route=" + route + " value=" + shown + " rating=" + rating
                    + " nav=" + navigation + " device=" + device;
        }
    }

    @PostMapping
    public ResponseEntity<Void> collect(HttpServletRequest request) throws IOException {
        byte[] body = request.getInputStream().readNBytes(MAX_BODY_BYTES + 1);
        if (body.length > MAX_BODY_BYTES) return ResponseEntity.status(413).build();
        for (Metric metric : parse(body)) vitals.info(metric.line());
        // The browser ignores the answer to a beacon; 204 keeps it empty.
        return ResponseEntity.noContent().build();
    }

    List<Metric> parse(byte[] body) {
        JsonNode root;
        try {
            root = mapper.readTree(body);
        } catch (JacksonException malformed) {
            return List.of();
        }
        JsonNode items = root == null ? null : root.path("metrics");
        if (items == null || !items.isArray()) return List.of();
        List<Metric> metrics = new ArrayList<>();
        for (JsonNode item : items) {
            if (metrics.size() == MAX_METRICS) break;
            Metric metric = metric(item);
            if (metric != null) metrics.add(metric);
        }
        return metrics;
    }

    private static Metric metric(JsonNode item) {
        String name = item.path("name").asString("");
        if (!NAMES.contains(name)) return null;
        JsonNode raw = item.path("value");
        if (!raw.isNumber()) return null;
        double value = raw.asDouble();
        double max = "CLS".equals(name) ? 10 : 120_000;
        if (!Double.isFinite(value) || value < 0 || value > max) return null;
        String rating = item.path("rating").asString("");
        if (!RATINGS.contains(rating)) return null;
        String navigation = item.path("nav").asString("navigate");
        String device = item.path("device").asString("");
        return new Metric(name, routeTemplate(item.path("route").asString("")), value, rating,
                NAVIGATIONS.contains(navigation) ? navigation : "other",
                DEVICES.contains(device) ? device : "unknown");
    }

    /**
     * The browser already sends a template, but it is not trusted: any segment that is not a plain word
     * (an id, a date, a token, an email) becomes ":id" again, so nothing personal reaches the log.
     */
    static String routeTemplate(String route) {
        if (route == null || !route.startsWith("/") || route.length() > 200) return "other";
        StringBuilder template = new StringBuilder();
        String[] segments = route.substring(1).split("/", -1);
        if (segments.length > 8) return "other";
        for (String segment : segments) {
            if (segment.isEmpty() && template.isEmpty() && segments.length == 1) break;
            template.append('/').append(WORD.matcher(segment).matches() || ":id".equals(segment) ? segment : ":id");
        }
        return template.isEmpty() ? "/" : template.toString();
    }
}
