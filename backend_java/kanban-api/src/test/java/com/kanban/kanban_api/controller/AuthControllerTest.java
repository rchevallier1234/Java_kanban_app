package com.kanban.kanban_api.controller;

import com.kanban.kanban_api.config.SecurityConfig;
import com.kanban.kanban_api.exception.EmailAlreadyExistsException;
import com.kanban.kanban_api.exception.GlobalExceptionHandler;
import com.kanban.kanban_api.model.dto.LoginRequest;
import com.kanban.kanban_api.model.dto.RegisterRequest;
import com.kanban.kanban_api.model.dto.LoginResponse;
import com.kanban.kanban_api.model.dto.RegisterResponse;
import com.kanban.kanban_api.repository.UserRepository;
import com.kanban.kanban_api.service.AuthService;
import com.kanban.kanban_api.service.TokenService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(AuthController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class AuthControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AuthService authService;

    @MockitoBean
    private TokenService tokenService;

    @MockitoBean
    private UserRepository userRepository;

    @Test
    void registerShouldReturnCreatedWithUserAndNoCookie() throws Exception {
        UUID userId = UUID.randomUUID();
        when(authService.registerUser(any(RegisterRequest.class)))
                .thenReturn(new RegisterResponse(new RegisterResponse.RegisteredUser(userId, "alice@example.com")));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE))
                .andExpect(jsonPath("$.user.id").value(userId.toString()))
                .andExpect(jsonPath("$.user.email").value("alice@example.com"))
                .andExpect(jsonPath("$.user.createdAt").doesNotExist());
    }

    @Test
    void registerShouldIgnoreUnknownFieldsSuchAsName() throws Exception {
        UUID userId = UUID.randomUUID();
        when(authService.registerUser(any(RegisterRequest.class)))
                .thenReturn(new RegisterResponse(new RegisterResponse.RegisteredUser(userId, "alice@example.com")));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Alice",
                                  "email": "alice@example.com",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.user.id").value(userId.toString()))
                .andExpect(jsonPath("$.user.email").value("alice@example.com"));
    }

    @Test
    void registerShouldReturnBadRequestWhenEmailIsInvalid() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "not-an-email",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("A valid email is required"))
                .andExpect(jsonPath("$.detail").value("A valid email is required"));
    }

    @Test
    void registerShouldReturnBadRequestWhenPasswordIsTooShort() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "short"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Password must contain at least 12 characters and not exceed 256 characters"))
                .andExpect(jsonPath("$.detail").value("Password must contain at least 12 characters and not exceed 256 characters"));
    }

    @Test
    void registerShouldReturnBadRequestWhenPasswordExceeds72Utf8Bytes() throws Exception {
        String tooLongAscii = "A".repeat(73);
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "%s"
                                }
                                """.formatted(tooLongAscii)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Password must not exceed 72 bytes"));

        String tooLongUtf8 = "é".repeat(37); // 74 bytes in UTF-8
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "%s"
                                }
                                """.formatted(tooLongUtf8)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Password must not exceed 72 bytes"));
    }

    @Test
    void registerShouldAcceptEmailWithLeadingAndTrailingWhitespace() throws Exception {
        UUID userId = UUID.randomUUID();
        when(authService.registerUser(any(RegisterRequest.class)))
                .thenReturn(new RegisterResponse(new RegisterResponse.RegisteredUser(userId, "alice@example.com")));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "  alice@example.com  ",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.user.email").value("alice@example.com"));
    }

    @Test
    void registerShouldReturnConflictWhenEmailAlreadyExists() throws Exception {
        when(authService.registerUser(any(RegisterRequest.class)))
                .thenThrow(new EmailAlreadyExistsException());

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("An account already exists with this email"))
                .andExpect(jsonPath("$.detail").value("An account already exists with this email"));
    }

    @Test
    void loginShouldReturnOkWithUserAndHttpOnlyCookie() throws Exception {
        UUID userId = UUID.randomUUID();
        Instant createdAt = Instant.parse("2026-09-09T00:00:00Z");
        when(authService.loginUser(any(LoginRequest.class)))
                .thenReturn(new AuthService.LoginResult(
                        new LoginResponse(new LoginResponse.LoggedInUser(userId, "alice@example.com", createdAt)),
                        "jwt-access-token"
                ));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, allOf(
                        containsString("access_token=jwt-access-token"),
                        containsString("HttpOnly"),
                        containsString("SameSite=Lax"),
                        containsString("Max-Age=3600"),
                        containsString("Path=/"),
                        not(containsString("Secure"))
                )))
                .andExpect(jsonPath("$.user.id").value(userId.toString()))
                .andExpect(jsonPath("$.user.email").value("alice@example.com"))
                .andExpect(jsonPath("$.user.createdAt").value("2026-09-09T00:00:00Z"));
    }

    @Test
    void loginOverHttpsShouldSetSecureCookieAttribute() throws Exception {
        UUID userId = UUID.randomUUID();
        Instant createdAt = Instant.parse("2026-09-09T00:00:00Z");
        when(authService.loginUser(any(LoginRequest.class)))
                .thenReturn(new AuthService.LoginResult(
                        new LoginResponse(new LoginResponse.LoggedInUser(userId, "alice@example.com", createdAt)),
                        "jwt-access-token"
                ));

        mockMvc.perform(post("/api/auth/login")
                        .secure(true)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Secure")));
    }

    @Test
    void loginShouldReturnUnauthorizedOnInvalidCredentials() throws Exception {
        when(authService.loginUser(any(LoginRequest.class)))
                .thenThrow(new BadCredentialsException("Invalid email or password"));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "WrongPassword!"
                                }
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Invalid email or password"))
                .andExpect(jsonPath("$.detail").value("Invalid email or password"));
    }

    @Test
    void loginShouldReturnBadRequestOnInvalidEmailOrEmptyPassword() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "not-an-email",
                                  "password": "password"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("A valid email is required"));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": ""
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Password is required"));
    }

    @Test
    void loginShouldReturnBadRequestWhenPasswordExceeds256Characters() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "%s"
                                }
                                """.formatted("A".repeat(257))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Password must not exceed 256 characters"))
                .andExpect(jsonPath("$.detail").value("Password must not exceed 256 characters"));

        verify(authService, never()).loginUser(any());
    }

    @Test
    void logoutShouldReturnNoContentAndClearAccessTokenCookie() throws Exception {
        mockMvc.perform(post("/api/auth/logout"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, allOf(
                        containsString("access_token="),
                        containsString("Max-Age=0"),
                        containsString("HttpOnly"),
                        containsString("SameSite=Lax"),
                        containsString("Path=/"),
                        not(containsString("Secure"))
                )));

        verify(authService, never()).logoutUser(any());
    }

    @Test
    void logoutWhenAuthenticatedWithCookieShouldRevokeTokenAndClearCookie() throws Exception {
        UUID userId = UUID.randomUUID();
        Instant now = Instant.now();
        Jwt jwt = Jwt.withTokenValue("valid-jwt")
                .header("alg", "HS256")
                .subject(userId.toString())
                .claim(TokenService.TOKEN_VERSION_CLAIM, 0L)
                .issuedAt(now)
                .expiresAt(now.plusSeconds(3600))
                .build();
        when(tokenService.verifyAccessToken("valid-jwt")).thenReturn(jwt);
        when(userRepository.findTokenVersionById(userId)).thenReturn(Optional.of(0L));

        mockMvc.perform(post("/api/auth/logout")
                        .cookie(new Cookie("access_token", "valid-jwt"))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, allOf(
                        containsString("access_token="),
                        containsString("Max-Age=0"),
                        containsString("HttpOnly"),
                        containsString("SameSite=Lax"),
                        containsString("Path=/")
                )));

        verify(authService).logoutUser(userId);
    }

    @Test
    void logoutWhenAuthenticatedWithBearerHeaderShouldRevokeTokenAndClearCookie() throws Exception {
        UUID userId = UUID.randomUUID();
        Instant now = Instant.now();
        Jwt jwt = Jwt.withTokenValue("valid-bearer-jwt")
                .header("alg", "HS256")
                .subject(userId.toString())
                .claim(TokenService.TOKEN_VERSION_CLAIM, 0L)
                .issuedAt(now)
                .expiresAt(now.plusSeconds(3600))
                .build();
        when(tokenService.verifyAccessToken("valid-bearer-jwt")).thenReturn(jwt);
        when(userRepository.findTokenVersionById(userId)).thenReturn(Optional.of(0L));

        mockMvc.perform(post("/api/auth/logout")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer valid-bearer-jwt"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));

        verify(authService).logoutUser(userId);
    }

    @Test
    void logoutWithInvalidTokenShouldNotRevokeAndStillClearCookie() throws Exception {
        when(tokenService.verifyAccessToken("invalid-jwt")).thenThrow(new JwtException("invalid"));

        mockMvc.perform(post("/api/auth/logout")
                        .cookie(new Cookie("access_token", "invalid-jwt"))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));

        verify(authService, never()).logoutUser(any());
    }

    @Test
    void logoutOverHttpsShouldSetSecureOnClearedCookie() throws Exception {
        mockMvc.perform(post("/api/auth/logout").secure(true))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, allOf(
                        containsString("access_token="),
                        containsString("Max-Age=0"),
                        containsString("Secure")
                )));
    }

    @Test
    void logoutShouldBlockCrossSiteRequest() throws Exception {
        mockMvc.perform(post("/api/auth/logout")
                        .header("Sec-Fetch-Site", "cross-site"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));
    }

    @Test
    void meShouldReturnUserIdWhenAuthenticated() throws Exception {
        UUID userId = UUID.randomUUID();
        Instant now = Instant.now();
        Jwt jwt = Jwt.withTokenValue("valid-jwt")
                .header("alg", "HS256")
                .subject(userId.toString())
                .claim(TokenService.TOKEN_VERSION_CLAIM, 0L)
                .issuedAt(now)
                .expiresAt(now.plusSeconds(3600))
                .build();
        when(tokenService.verifyAccessToken("valid-jwt")).thenReturn(jwt);
        when(userRepository.findTokenVersionById(userId)).thenReturn(Optional.of(0L));

        mockMvc.perform(get("/api/auth/me")
                        .cookie(new Cookie("access_token", "valid-jwt")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(userId.toString()));
    }

    @Test
    void meShouldReturnUnauthorizedWhenUnauthenticated() throws Exception {
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void protectedEndpointShouldReturnUnauthorizedWhenUnauthenticated() throws Exception {
        mockMvc.perform(get("/api/protected"))
                .andExpect(status().isUnauthorized());
    }
}
