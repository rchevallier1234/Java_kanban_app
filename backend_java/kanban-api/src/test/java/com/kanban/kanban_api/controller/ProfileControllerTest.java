package com.kanban.kanban_api.controller;

import com.kanban.kanban_api.config.SecurityConfig;
import com.kanban.kanban_api.exception.EmailAlreadyExistsException;
import com.kanban.kanban_api.exception.GlobalExceptionHandler;
import com.kanban.kanban_api.exception.InvalidPasswordException;
import com.kanban.kanban_api.exception.UserNotFoundException;
import com.kanban.kanban_api.model.dto.ChangePasswordRequest;
import com.kanban.kanban_api.model.dto.DeleteAccountRequest;
import com.kanban.kanban_api.model.dto.ProfileExportResponse;
import com.kanban.kanban_api.model.dto.ProfileResponse;
import com.kanban.kanban_api.model.dto.UpdateProfileRequest;
import com.kanban.kanban_api.repository.UserRepository;
import com.kanban.kanban_api.service.ProfileService;
import com.kanban.kanban_api.service.TokenService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(ProfileController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class ProfileControllerTest {

    private static final String ACCESS_TOKEN = "valid-jwt-token";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ProfileService profileService;

    @MockitoBean
    private TokenService tokenService;

    @MockitoBean
    private UserRepository userRepository;

    @Test
    void getProfileShouldReturnUnauthorizedWithoutCookie() throws Exception {
        mockMvc.perform(get("/api/profile"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void getProfileShouldReturnUnauthorizedWhenCookieTokenIsInvalid() throws Exception {
        when(tokenService.verifyAccessToken("expired-token")).thenThrow(new JwtException("expired"));

        mockMvc.perform(get("/api/profile")
                        .cookie(new Cookie("access_token", "expired-token")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void getProfileShouldReturnOkWithUserProfile() throws Exception {
        UUID userId = UUID.randomUUID();
        Instant createdAt = Instant.parse("2026-09-09T00:00:00Z");
        Instant updatedAt = Instant.parse("2026-09-10T00:00:00Z");
        stubValidToken(userId);
        when(profileService.getProfile(userId)).thenReturn(new ProfileResponse(
                new ProfileResponse.UserProfile(userId, "Alice Dupont", "alice@example.com", createdAt, updatedAt)
        ));

        mockMvc.perform(get("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.id").value(userId.toString()))
                .andExpect(jsonPath("$.user.displayName").value("Alice Dupont"))
                .andExpect(jsonPath("$.user.email").value("alice@example.com"))
                .andExpect(jsonPath("$.user.createdAt").value("2026-09-09T00:00:00Z"))
                .andExpect(jsonPath("$.user.updatedAt").value("2026-09-10T00:00:00Z"));
    }

    @Test
    void getProfileShouldReturnNotFoundWhenUserDoesNotExist() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);
        when(profileService.getProfile(userId)).thenThrow(new UserNotFoundException());

        mockMvc.perform(get("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("User not found"));
    }

    @Test
    void updateProfileShouldReturnOkWithUpdatedProfile() throws Exception {
        UUID userId = UUID.randomUUID();
        Instant createdAt = Instant.parse("2026-09-09T00:00:00Z");
        Instant updatedAt = Instant.parse("2026-09-11T00:00:00Z");
        stubValidToken(userId);
        when(profileService.updateProfile(eq(userId), any(UpdateProfileRequest.class)))
                .thenReturn(new ProfileResponse(
                        new ProfileResponse.UserProfile(userId, "Marie Dupont", "marie@example.com", createdAt, updatedAt)
                ));

        mockMvc.perform(patch("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "displayName": "Marie Dupont",
                                  "email": "marie@example.com"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.id").value(userId.toString()))
                .andExpect(jsonPath("$.user.displayName").value("Marie Dupont"))
                .andExpect(jsonPath("$.user.email").value("marie@example.com"));
    }

    @Test
    void updateProfileShouldReturnBadRequestOnInvalidEmailOrTooLongDisplayName() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(patch("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "displayName": "Marie",
                                  "email": "not-an-email"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("A valid email address is required"));

        String longName = "a".repeat(101);
        mockMvc.perform(patch("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "displayName": "%s",
                                  "email": "marie@example.com"
                                }
                                """.formatted(longName)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Display name must not exceed 100 characters"));
    }

    @Test
    void updateProfileShouldReturnConflictWhenEmailAlreadyUsed() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);
        when(profileService.updateProfile(eq(userId), any(UpdateProfileRequest.class)))
                .thenThrow(new EmailAlreadyExistsException("This email address is already used"));

        mockMvc.perform(patch("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "displayName": "Marie",
                                  "email": "taken@example.com"
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("This email address is already used"));
    }

    @Test
    void changePasswordShouldReturnNoContentAndRefreshAuthCookieOnSuccess() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);
        when(profileService.changePassword(eq(userId), any(ChangePasswordRequest.class)))
                .thenReturn("refreshed-jwt-token");

        mockMvc.perform(patch("/api/profile/password")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "OldPassword1234!",
                                  "newPassword": "NewPassword5678!"
                                }
                                """))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, allOf(
                        containsString("access_token=refreshed-jwt-token"),
                        containsString("HttpOnly"),
                        containsString("SameSite=Lax"),
                        containsString("Max-Age=3600"),
                        containsString("Path=/")
                )));
    }

    @Test
    void updateProfileShouldAcceptWhitespacePaddedEmailAndDisplayName() throws Exception {
        UUID userId = UUID.randomUUID();
        Instant now = Instant.parse("2026-09-11T00:00:00Z");
        stubValidToken(userId);
        when(profileService.updateProfile(eq(userId), any(UpdateProfileRequest.class)))
                .thenReturn(new ProfileResponse(
                        new ProfileResponse.UserProfile(userId, "a".repeat(100), "marie@example.com", now, now)
                ));

        mockMvc.perform(patch("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "displayName": "  %s  ",
                                  "email": "  marie@example.com  "
                                }
                                """.formatted("a".repeat(100))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.email").value("marie@example.com"));
    }

    @Test
    void changePasswordShouldRejectNewPasswordOver72Bytes() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(patch("/api/profile/password")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "OldPassword1234!",
                                  "newPassword": "%s"
                                }
                                """.formatted("A".repeat(73))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("New password must not exceed 72 bytes"));
    }

    @Test
    void updateProfileShouldBlockCrossSiteRequest() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(patch("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "cross-site")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "displayName": "Attacker",
                                  "email": "attacker@evil.example"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));
    }

    @Test
    void changePasswordShouldReturnBadRequestWhenCurrentPasswordIncorrectOrNewPasswordTooShort() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(patch("/api/profile/password")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "OldPassword1234!",
                                  "newPassword": "short"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("New password must contain at least 12 characters and not exceed 256 characters"));

        doThrow(new InvalidPasswordException("Current password is incorrect"))
                .when(profileService).changePassword(eq(userId), any(ChangePasswordRequest.class));

        mockMvc.perform(patch("/api/profile/password")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "WrongPassword!",
                                  "newPassword": "NewPassword5678!"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Current password is incorrect"));
    }

    @Test
    void changePasswordShouldReturnBadRequestWhenCurrentPasswordExceeds256Characters() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(patch("/api/profile/password")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "%s",
                                  "newPassword": "NewPassword5678!"
                                }
                                """.formatted("A".repeat(257))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Password must not exceed 256 characters"));
    }

    @Test
    void exportDataShouldReturnAttachmentJsonDocument() throws Exception {
        UUID userId = UUID.randomUUID();
        Instant exportedAt = Instant.parse("2026-11-26T16:30:00Z");
        Instant createdAt = Instant.parse("2026-09-09T00:00:00Z");
        Instant updatedAt = Instant.parse("2026-09-10T00:00:00Z");
        stubValidToken(userId);
        when(profileService.exportUserData(userId)).thenReturn(new ProfileExportResponse(
                exportedAt,
                new ProfileResponse.UserProfile(userId, "Alice", "alice@example.com", createdAt, updatedAt),
                List.of()
        ));

        mockMvc.perform(get("/api/profile/export")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN)))
                .andExpect(status().isOk())
                .andExpect(content().contentType("application/json;charset=UTF-8"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"personal-data.json\""))
                .andExpect(jsonPath("$.exportedAt").value("2026-11-26T16:30:00Z"))
                .andExpect(jsonPath("$.profile.id").value(userId.toString()))
                .andExpect(jsonPath("$.profile.displayName").value("Alice"))
                .andExpect(jsonPath("$.profile.email").value("alice@example.com"))
                .andExpect(jsonPath("$.projects").isArray())
                .andExpect(jsonPath("$.projects").isEmpty());
    }

    @Test
    void deleteAccountShouldReturnNoContentAndClearAuthCookies() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);
        doNothing().when(profileService).deleteAccount(eq(userId), any(DeleteAccountRequest.class));

        mockMvc.perform(delete("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "password": "SecretPassword123!"
                                }
                                """))
                .andExpect(status().isNoContent())
                .andExpect(header().stringValues(HttpHeaders.SET_COOKIE, hasItem(allOf(
                        containsString("access_token="),
                        containsString("Max-Age=0"),
                        containsString("HttpOnly"),
                        containsString("SameSite=Lax"),
                        containsString("Path=/"),
                        not(containsString("Secure"))
                ))))
                .andExpect(header().stringValues(HttpHeaders.SET_COOKIE, hasItem(allOf(
                        containsString("refresh_token="),
                        containsString("Max-Age=0"),
                        containsString("HttpOnly"),
                        containsString("SameSite=Lax"),
                        containsString("Path=/")
                ))));
    }

    @Test
    void deleteAccountOverHttpsShouldSetSecureOnClearedCookies() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);
        doNothing().when(profileService).deleteAccount(eq(userId), any(DeleteAccountRequest.class));

        mockMvc.perform(delete("/api/profile")
                        .secure(true)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "password": "SecretPassword123!"
                                }
                                """))
                .andExpect(status().isNoContent())
                .andExpect(header().stringValues(HttpHeaders.SET_COOKIE, hasItem(allOf(
                        containsString("access_token="),
                        containsString("Max-Age=0"),
                        containsString("Secure")
                ))));
    }

    @Test
    void deleteAccountShouldReturnBadRequestWhenPasswordMissingOrIncorrect() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(delete("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "password": ""
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Password is required"));

        doThrow(new InvalidPasswordException("Password is incorrect"))
                .when(profileService).deleteAccount(eq(userId), any(DeleteAccountRequest.class));

        mockMvc.perform(delete("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "password": "WrongPassword!"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Password is incorrect"));
    }

    @Test
    void deleteAccountShouldReturnBadRequestWhenPasswordExceeds256Characters() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(delete("/api/profile")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "password": "%s"
                                }
                                """.formatted("A".repeat(257))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Password must not exceed 256 characters"));
    }

    private void stubValidToken(UUID userId) {
        Instant now = Instant.now();
        Jwt jwt = Jwt.withTokenValue(ACCESS_TOKEN)
                .header("alg", "HS256")
                .subject(userId.toString())
                .claim(TokenService.TOKEN_VERSION_CLAIM, 0L)
                .issuedAt(now)
                .expiresAt(now.plusSeconds(3600))
                .build();
        when(tokenService.verifyAccessToken(ACCESS_TOKEN)).thenReturn(jwt);
        when(userRepository.findTokenVersionById(userId)).thenReturn(Optional.of(0L));
    }
}
