package com.ascension.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Crashes of the app in people's browsers, which otherwise nobody hears about. Like Web Vitals it
 * needs no session, stores nothing and does not say who it was: one log line per crash, with emails,
 * ids and addresses removed. Rate limited per IP in the same group.
 */
@RestController
@RequestMapping("/api/client-errors")
public class ClientErrorController {

    static final String LOGGER = "com.ascension.client-errors";
    private static final Logger errors = LoggerFactory.getLogger(LOGGER);
    private static final int MAX_BODY_BYTES = 8192;
    private static final Set<String> KINDS = Set.of("render", "error", "rejection");
    private static final Pattern EMAIL = Pattern.compile("[^\\s@\"'<>]+@[^\\s@\"'<>]+");
    private static final Pattern QUERY = Pattern.compile("[?#][^\\s)]*");
    private static final Pattern ID = Pattern.compile("[0-9a-fA-F-]{16,}|[A-Za-z0-9_-]{32,}");
    private static final Pattern VERSION = Pattern.compile("[A-Za-z0-9._-]{1,40}");

    private final ObjectMapper mapper;

    public ClientErrorController(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    @PostMapping
    public ResponseEntity<Void> report(HttpServletRequest request) throws IOException {
        byte[] body = request.getInputStream().readNBytes(MAX_BODY_BYTES + 1);
        if (body.length > MAX_BODY_BYTES) return ResponseEntity.status(413).build();
        String line = line(body);
        if (line != null) errors.warn(line);
        return ResponseEntity.noContent().build();
    }

    String line(byte[] body) {
        JsonNode root;
        try {
            root = mapper.readTree(body);
        } catch (JacksonException malformed) {
            return null;
        }
        if (root == null || !root.isObject()) return null;
        String kind = root.path("kind").asString("");
        String version = root.path("version").asString("");
        return "client_error kind=" + (KINDS.contains(kind) ? kind : "other")
                + " version=" + (VERSION.matcher(version).matches() ? version : "unknown")
                + " route=" + WebVitalsController.routeTemplate(root.path("route").asString(""))
                + " message=\"" + clean(root.path("message").asString(""), 300)
                + "\" stack=\"" + clean(root.path("stack").asString(""), 1500) + "\"";
    }

    /** One line, bounded, without anything that could point to a person. */
    static String clean(String text, int max) {
        String cut = text.length() > max ? text.substring(0, max) : text;
        String oneLine = cut.replaceAll("[\\p{Cntrl}\"]+", " ");
        return ID.matcher(QUERY.matcher(EMAIL.matcher(oneLine).replaceAll("[email]")).replaceAll("")).replaceAll("[id]").trim();
    }
}
