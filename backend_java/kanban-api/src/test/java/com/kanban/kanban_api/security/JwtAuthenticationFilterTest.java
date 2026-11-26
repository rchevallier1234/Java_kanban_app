package com.kanban.kanban_api.security;

import com.kanban.kanban_api.repository.UserRepository;
import com.kanban.kanban_api.service.TokenService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class JwtAuthenticationFilterTest {

    @Mock
    private TokenService tokenService;

    @Mock
    private UserRepository userRepository;

    @Mock
    private FilterChain filterChain;

    private JwtAuthenticationFilter filter;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.clearContext();
        filter = new JwtAuthenticationFilter(tokenService, userRepository);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void shouldAuthenticateFromAccessTokenCookie() throws Exception {
        UUID userId = UUID.randomUUID();
        Jwt jwt = buildJwt(userId.toString(), 0L);
        when(tokenService.verifyAccessToken("valid-cookie-token")).thenReturn(jwt);
        when(userRepository.findTokenVersionById(userId)).thenReturn(Optional.of(0L));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(new Cookie("access_token", "valid-cookie-token"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        assertThat(auth).isNotNull();
        assertThat(auth.isAuthenticated()).isTrue();
        assertThat(auth.getPrincipal()).isEqualTo(userId);
        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldAuthenticateFromBearerAuthorizationHeaderWhenCookieMissing() throws Exception {
        UUID userId = UUID.randomUUID();
        Jwt jwt = buildJwt(userId.toString(), 2L);
        when(tokenService.verifyAccessToken("valid-bearer-token")).thenReturn(jwt);
        when(userRepository.findTokenVersionById(userId)).thenReturn(Optional.of(2L));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(HttpHeaders.AUTHORIZATION, "Bearer valid-bearer-token");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        assertThat(auth).isNotNull();
        assertThat(auth.getPrincipal()).isEqualTo(userId);
        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldLeaveContextEmptyWhenTokenIsInvalid() throws Exception {
        when(tokenService.verifyAccessToken("bad-token")).thenThrow(new JwtException("invalid"));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(new Cookie("access_token", "bad-token"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldLeaveContextEmptyWhenSubjectIsNotUuid() throws Exception {
        Jwt jwt = buildJwt("not-a-uuid", 0L);
        when(tokenService.verifyAccessToken("token-with-bad-sub")).thenReturn(jwt);

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(new Cookie("access_token", "token-with-bad-sub"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldLeaveContextEmptyWhenTokenVersionClaimIsMissing() throws Exception {
        UUID userId = UUID.randomUUID();
        Instant now = Instant.now();
        Jwt jwt = Jwt.withTokenValue("token")
                .header("alg", "HS256")
                .subject(userId.toString())
                .issuedAt(now)
                .expiresAt(now.plusSeconds(3600))
                .build();
        when(tokenService.verifyAccessToken("token-without-ver")).thenReturn(jwt);

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(new Cookie("access_token", "token-without-ver"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verifyNoInteractions(userRepository);
        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldLeaveContextEmptyWhenTokenVersionIsRevoked() throws Exception {
        UUID userId = UUID.randomUUID();
        Jwt jwt = buildJwt(userId.toString(), 0L);
        when(tokenService.verifyAccessToken("stale-token")).thenReturn(jwt);
        when(userRepository.findTokenVersionById(userId)).thenReturn(Optional.of(1L));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(new Cookie("access_token", "stale-token"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldLeaveContextEmptyWhenUserHasBeenDeleted() throws Exception {
        UUID userId = UUID.randomUUID();
        Jwt jwt = buildJwt(userId.toString(), 0L);
        when(tokenService.verifyAccessToken("deleted-user-token")).thenReturn(jwt);
        when(userRepository.findTokenVersionById(userId)).thenReturn(Optional.empty());

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(new Cookie("access_token", "deleted-user-token"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verify(filterChain).doFilter(request, response);
    }

    @Test
    void shouldSkipVerificationWhenNoTokenIsPresent() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verifyNoInteractions(tokenService);
        verifyNoInteractions(userRepository);
        verify(filterChain).doFilter(request, response);
    }

    private Jwt buildJwt(String subject, long tokenVersion) {
        Instant now = Instant.now();
        return Jwt.withTokenValue("token")
                .header("alg", "HS256")
                .subject(subject)
                .claim(TokenService.TOKEN_VERSION_CLAIM, tokenVersion)
                .issuedAt(now)
                .expiresAt(now.plusSeconds(3600))
                .build();
    }
}
