package com.ascension.interceptor;

import com.ascension.config.RateLimitProperties;
import com.ascension.service.ratelimit.InMemoryRateLimiterService;
import com.ascension.service.ratelimit.RateLimiterService;
import com.ascension.util.RequestPaths;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.time.Duration;

@Component
public class RateLimitInterceptor implements HandlerInterceptor {

    public static final String CHECKED_ATTRIBUTE = RateLimitInterceptor.class.getName() + ".checked";

    public static final int MAX_REQUESTS_PER_MINUTE = 20;
    public static final int USER_MAX_REQUESTS_PER_MINUTE = 10;

    private final RateLimiterService rateLimiterService;
    private final RateLimitProperties properties;

    public RateLimitInterceptor() {
        this(new InMemoryRateLimiterService(), new RateLimitProperties());
    }

    @Autowired
    public RateLimitInterceptor(
            @Autowired(required = false) RateLimiterService rateLimiterService,
            @Autowired(required = false) RateLimitProperties properties) {
        this.rateLimiterService = rateLimiterService != null ? rateLimiterService : new InMemoryRateLimiterService();
        this.properties = properties != null ? properties : new RateLimitProperties();
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        if (Boolean.TRUE.equals(request.getAttribute(CHECKED_ATTRIBUTE))) return true;
        String path = RequestPaths.of(request);
        String method = request.getMethod();

        // A request must pass its endpoint group bucket and, for authenticated writes, the per-user bucket.
        String group = groupOf(path);
        if (group != null) {
            int capacity = capacityForGroup(group);
            String clientId = clientId(group, request);
            String key = group + ":" + clientId;

            // The client's own bucket goes first: requests already refused there do not use up the
            // room that everyone behind the same proxy shares.
            if (!rateLimiterService.tryConsume(key, capacity, Duration.ofMinutes(1))) {
                return rejectTooManyRequests(response);
            }

            // A client seen through an untrusted proxy (Vercel's edge in production) is keyed by the
            // address that proxy reports, which a caller reaching the backend directly could forge.
            // The proxy's own address then gets a wider bucket, so forged addresses stay bounded.
            String proxy = request.getRemoteAddr();
            if (clientId.startsWith("ip:") && !clientId.equals("ip:" + proxy)) {
                String proxyKey = group + ":proxy:" + proxy;
                int proxyCapacity = capacity * Math.max(1, properties.getProxyHopMultiplier());
                if (!rateLimiterService.tryConsume(proxyKey, proxyCapacity, Duration.ofMinutes(1))) {
                    return rejectTooManyRequests(response);
                }
            }
        }

        if (isWriteMethod(method)) {
            Authentication auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth != null && auth.isAuthenticated() && !(auth instanceof AnonymousAuthenticationToken)) {
                String writeKey = "write:user:" + auth.getName();
                if (!rateLimiterService.tryConsume(writeKey, properties.getUserWriteLimit(), Duration.ofMinutes(1))) {
                    return rejectTooManyRequests(response);
                }
            }
        }

        return true;
    }

    private static boolean isWriteMethod(String method) {
        if (method == null) return false;
        String m = method.toUpperCase();
        return m.equals("POST") || m.equals("PUT") || m.equals("DELETE") || m.equals("PATCH");
    }

    private int capacityForGroup(String group) {
        return switch (group) {
            case "login" -> properties.getLoginLimit();
            case "sign-up" -> properties.getSignUpLimit();
            case "refresh" -> properties.getRefreshLimit();
            case "logout" -> properties.getLogoutLimit();
            case "import" -> properties.getImportLimit();
            case "restore" -> properties.getRestoreLimit();
            case "export" -> properties.getExportLimit();
            case "ai" -> properties.getAiLimit();
            case "food-external" -> properties.getFoodExternalLimit();
            case "push" -> properties.getPushLimit();
            case "user" -> properties.getUserLimit();
            case "coach" -> properties.getCoachLimit();
            case "photos" -> properties.getPhotoLimit();
            case "public" -> properties.getPublicLimit();
            case "vitals" -> properties.getVitalsLimit();
            default -> properties.getMaxRequestsPerMinute();
        };
    }

    public static String groupOf(String path) {
        if (path == null) {
            return null;
        }
        // Exact endpoints first: the prefix groups below would also match them.
        // These send an email to whatever address is typed, so they get a tighter bucket of their own.
        if (path.equals("/api/auth/password/register") || path.equals("/api/auth/password/reset-request")) {
            return "sign-up";
        }
        // Every way of signing in (Google, password, passkey) shares the per-IP login bucket.
        if (path.equals("/api/auth/login") || path.startsWith("/api/auth/login/")
                || path.startsWith("/api/auth/password/") || path.startsWith("/api/auth/passkeys/")) {
            return "login";
        }
        if (path.equals("/api/auth/refresh") || path.startsWith("/api/auth/refresh/")) {
            return "refresh";
        }
        if (path.equals("/api/auth/logout") || path.startsWith("/api/auth/logout/")) {
            return "logout";
        }
        if (path.equals("/api/workouts/import") || path.startsWith("/api/workouts/import/")) {
            return "import";
        }
        if (path.equals("/api/user/restore") || path.startsWith("/api/user/restore/")) {
            return "restore";
        }
        if (path.equals("/api/user/export") || path.startsWith("/api/user/export/")) {
            return "export";
        }

        // Domain-level groups
        if (path.startsWith("/api/auth")) {
            return "auth";
        }
        if (path.startsWith("/api/nutrition/ai")) {
            return "ai";
        }
        if (path.startsWith("/api/food-external")) {
            return "food-external";
        }
        if (path.startsWith("/api/push")) {
            return "push";
        }
        if (path.startsWith("/api/user")) {
            return "user";
        }
        // Covers both /api/coach (the coach's side) and /api/coaching (the client's side).
        if (path.startsWith("/api/coach")) {
            return "coach";
        }
        if (path.startsWith("/api/progress-photos")) {
            return "photos";
        }
        if (path.startsWith("/api/public")) {
            return "public";
        }
        if (path.equals("/api/vitals") || path.equals("/api/client-errors")) {
            return "vitals";
        }
        return null;
    }

    private static String clientId(String group, HttpServletRequest request) {
        // IP-keyed groups: login, refresh, auth
        if ("auth".equals(group) || "login".equals(group) || "sign-up".equals(group) || "refresh".equals(group) || "public".equals(group)
                || "vitals".equals(group)) {
            return "ip:" + clientIp(request);
        }

        // Authenticated user keyed (or fallback to IP if anonymous)
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.isAuthenticated() && !(auth instanceof AnonymousAuthenticationToken)) {
            return "user:" + auth.getName();
        }
        return "ip:" + clientIp(request);
    }

    private static final java.util.regex.Pattern IP_LITERAL = java.util.regex.Pattern.compile("[0-9A-Fa-f:.]{2,45}");

    /**
     * The visitor's address. Tomcat's RemoteIpValve has already promoted the first untrusted hop
     * (Vercel's edge, behind Heroku's router) to the remote address and left the hops before it in
     * X-Forwarded-For; the last of those is the address the edge received the request from.
     */
    public static String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null) {
            int comma = forwarded.lastIndexOf(',');
            String candidate = forwarded.substring(comma + 1).trim();
            if (IP_LITERAL.matcher(candidate).matches()) {
                return candidate;
            }
        }
        return request.getRemoteAddr();
    }

    private static boolean rejectTooManyRequests(HttpServletResponse response) throws Exception {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader("Retry-After", "60");
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"error\":\"Demasiadas peticiones. Por favor, inténtalo de nuevo en unos minutos.\"}");
        return false;
    }
}
