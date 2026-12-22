package com.ascension.filter;

import com.ascension.util.AppClock;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.DateTimeException;
import java.time.ZoneId;

/** "Today" is the day on the phone that asks, sent as an IANA zone; without it, the day in Madrid. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class TimeZoneFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-Time-Zone";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        ZoneId zone = parse(request.getHeader(HEADER));
        if (zone == null) {
            chain.doFilter(request, response);
            return;
        }
        AppClock.useZone(zone);
        try {
            chain.doFilter(request, response);
        } finally {
            AppClock.useDefaultZone();
        }
    }

    static ZoneId parse(String header) {
        if (header == null || header.isBlank() || header.length() > 64) {
            return null;
        }
        try {
            return ZoneId.of(header.trim());
        } catch (DateTimeException unknown) {
            return null;
        }
    }
}
