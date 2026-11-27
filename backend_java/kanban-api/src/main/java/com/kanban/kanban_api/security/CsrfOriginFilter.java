package com.kanban.kanban_api.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;

public class CsrfOriginFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(CsrfOriginFilter.class);
    private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS", "TRACE");
    private static final String SEC_FETCH_SITE_HEADER = "Sec-Fetch-Site";
    private static final String FORBIDDEN_BODY = """
            {"type":"about:blank","title":"Forbidden","status":403,"detail":"Cross-site request blocked","error":"Cross-site request blocked"}""";

    private final String allowedOrigin;

    public CsrfOriginFilter(String allowedOrigin) {
        this.allowedOrigin = normalizeOrigin(allowedOrigin);
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        if (SAFE_METHODS.contains(request.getMethod())) {
            filterChain.doFilter(request, response);
            return;
        }

        if (!isRequestOriginAllowed(request)) {
            log.warn("Blocked cross-site {} request to {}", request.getMethod(), request.getRequestURI());
            response.setStatus(HttpStatus.FORBIDDEN.value());
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
            response.getWriter().write(FORBIDDEN_BODY);
            return;
        }

        filterChain.doFilter(request, response);
    }

    private boolean isRequestOriginAllowed(HttpServletRequest request) {
        String selfOrigin = buildSelfOrigin(request);
        String originHeader = request.getHeader(HttpHeaders.ORIGIN);
        String normalizedOrigin = normalizeOrigin(originHeader);
        String secFetchSite = request.getHeader(SEC_FETCH_SITE_HEADER);

        if (secFetchSite != null && !secFetchSite.isBlank()) {
            String fetchSite = secFetchSite.trim().toLowerCase(Locale.ROOT);
            if (!fetchSite.equals("same-origin") && !fetchSite.equals("none")) {
                if (normalizedOrigin == null || !normalizedOrigin.equals(allowedOrigin)) {
                    return false;
                }
            }
        }

        if (originHeader != null && !originHeader.isBlank()) {
            return normalizedOrigin != null
                    && (normalizedOrigin.equals(selfOrigin) || normalizedOrigin.equals(allowedOrigin));
        }

        String refererHeader = request.getHeader(HttpHeaders.REFERER);
        if (refererHeader != null && !refererHeader.isBlank()) {
            String refererOrigin = normalizeOrigin(refererHeader);
            return refererOrigin != null
                    && (refererOrigin.equals(selfOrigin) || refererOrigin.equals(allowedOrigin));
        }

        if (secFetchSite != null && !secFetchSite.isBlank()) {
            String fetchSite = secFetchSite.trim().toLowerCase(Locale.ROOT);
            return fetchSite.equals("same-origin") || fetchSite.equals("none");
        }

        // Cookie sessions are auto-sent by browsers: require Origin/Referer/Sec-Fetch-Site.
        // Non-browser clients (curl, Bearer token) may omit those headers.
        return !hasAccessTokenCookie(request);
    }

    private static boolean hasAccessTokenCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return false;
        }
        for (Cookie cookie : cookies) {
            if (JwtAuthenticationFilter.ACCESS_TOKEN_COOKIE_NAME.equals(cookie.getName())
                    && cookie.getValue() != null
                    && !cookie.getValue().isBlank()) {
                return true;
            }
        }
        return false;
    }

    private String buildSelfOrigin(HttpServletRequest request) {
        String scheme = request.getScheme() != null ? request.getScheme().toLowerCase(Locale.ROOT) : "http";
        String host = request.getServerName() != null ? request.getServerName().toLowerCase(Locale.ROOT) : "localhost";
        int port = request.getServerPort();
        return formatOrigin(scheme, host, port);
    }

    private static String normalizeOrigin(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            URI uri = URI.create(value.trim());
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null) {
                return null;
            }
            return formatOrigin(scheme.toLowerCase(Locale.ROOT), host.toLowerCase(Locale.ROOT), uri.getPort());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private static String formatOrigin(String scheme, String host, int port) {
        boolean isDefaultPort = port <= 0
                || ("http".equals(scheme) && port == 80)
                || ("https".equals(scheme) && port == 443);
        return isDefaultPort ? scheme + "://" + host : scheme + "://" + host + ":" + port;
    }
}
