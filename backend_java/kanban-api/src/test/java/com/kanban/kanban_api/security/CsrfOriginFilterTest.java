package com.kanban.kanban_api.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

@ExtendWith(MockitoExtension.class)
class CsrfOriginFilterTest {

    private static final String ALLOWED_ORIGIN = "http://localhost:3001";

    @Mock
    private FilterChain filterChain;

    private CsrfOriginFilter filter;

    @BeforeEach
    void setUp() {
        filter = new CsrfOriginFilter(ALLOWED_ORIGIN);
    }

    @Test
    void shouldAllowSafeMethodsEvenWithCrossSiteHeaders() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/profile");
        request.addHeader("Sec-Fetch-Site", "cross-site");
        request.addHeader(HttpHeaders.ORIGIN, "https://evil.example");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldAllowSameOriginUnsafeRequest() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("PATCH", "/api/profile");
        request.setScheme("https");
        request.setServerName("kanban.example.com");
        request.setServerPort(443);
        request.addHeader("Sec-Fetch-Site", "same-origin");
        request.addHeader(HttpHeaders.ORIGIN, "https://kanban.example.com");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldAllowConfiguredFrontendOriginOnSameSiteDevSetup() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/logout");
        request.setScheme("http");
        request.setServerName("localhost");
        request.setServerPort(3000);
        request.addHeader("Sec-Fetch-Site", "same-site");
        request.addHeader(HttpHeaders.ORIGIN, "http://localhost:3001");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldBlockCrossSiteUnsafeRequest() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("DELETE", "/api/profile");
        request.addHeader("Sec-Fetch-Site", "cross-site");
        request.addHeader(HttpHeaders.ORIGIN, "https://evil.example");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        verifyNoInteractions(filterChain);
        assertThat(response.getStatus()).isEqualTo(HttpStatus.FORBIDDEN.value());
        assertThat(response.getContentType()).startsWith(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        assertThat(response.getContentAsString()).contains("Cross-site request blocked");
    }

    @Test
    void shouldBlockSameSiteSubdomainAttack() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("PATCH", "/api/profile/password");
        request.setScheme("https");
        request.setServerName("app.example.com");
        request.setServerPort(443);
        request.addHeader("Sec-Fetch-Site", "same-site");
        request.addHeader(HttpHeaders.ORIGIN, "https://evil.example.com");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        verifyNoInteractions(filterChain);
        assertThat(response.getStatus()).isEqualTo(HttpStatus.FORBIDDEN.value());
    }

    @Test
    void shouldBlockNullOriginHeader() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/logout");
        request.addHeader(HttpHeaders.ORIGIN, "null");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        verifyNoInteractions(filterChain);
        assertThat(response.getStatus()).isEqualTo(HttpStatus.FORBIDDEN.value());
    }

    @Test
    void shouldBlockForeignRefererWhenOriginIsAbsent() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/logout");
        request.setScheme("https");
        request.setServerName("kanban.example.com");
        request.setServerPort(443);
        request.addHeader(HttpHeaders.REFERER, "https://evil.example/phish");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        verifyNoInteractions(filterChain);
        assertThat(response.getStatus()).isEqualTo(HttpStatus.FORBIDDEN.value());
    }

    @Test
    void shouldAllowNonBrowserClientsWithoutOriginHeaders() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldAllowCookieAuthenticatedRequestWithSameOriginFetchSiteAndNoOrigin() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/logout");
        request.setCookies(new Cookie("access_token", "jwt-token"));
        request.addHeader("Sec-Fetch-Site", "same-origin");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldBlockCookieAuthenticatedRequestWithoutOriginHeaders() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("DELETE", "/api/profile");
        request.setCookies(new Cookie("access_token", "jwt-token"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        verifyNoInteractions(filterChain);
        assertThat(response.getStatus()).isEqualTo(HttpStatus.FORBIDDEN.value());
        assertThat(response.getContentAsString()).contains("Cross-site request blocked");
    }
}
