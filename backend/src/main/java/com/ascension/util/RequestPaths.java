package com.ascension.util;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.util.UriUtils;

import java.nio.charset.StandardCharsets;

/**
 * The path of a request as the controllers are matched: decoded and without path parameters.
 * {@code getRequestURI()} is raw, so a rule comparing it is skipped by writing {@code /api/%61uth}.
 */
public final class RequestPaths {

    private RequestPaths() {
    }

    public static String of(HttpServletRequest request) {
        return decode(request.getRequestURI());
    }

    static String decode(String uri) {
        if (uri == null || (uri.indexOf('%') < 0 && uri.indexOf(';') < 0)) {
            return uri;
        }
        String plain = uri.replaceAll(";[^/]*", "");
        try {
            return UriUtils.decode(plain, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException malformed) {
            return plain; // Tomcat has already refused anything it cannot decode.
        }
    }
}
