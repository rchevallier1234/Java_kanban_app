package com.kanban.kanban_api.controller;

import com.kanban.kanban_api.model.dto.ChangePasswordRequest;
import com.kanban.kanban_api.model.dto.DeleteAccountRequest;
import com.kanban.kanban_api.model.dto.ProfileExportResponse;
import com.kanban.kanban_api.model.dto.ProfileResponse;
import com.kanban.kanban_api.model.dto.UpdateProfileRequest;
import com.kanban.kanban_api.security.AuthCookieFactory;
import com.kanban.kanban_api.service.ProfileService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

@RestController
@RequestMapping("/api/profile")
@Tag(name = "Profile", description = "User profile and personal data management")
public class ProfileController {

    private static final String REFRESH_COOKIE_NAME = "refresh_token";
    private static final String EXPORT_FILENAME = "personal-data.json";
    private static final MediaType APPLICATION_JSON_UTF8 =
            new MediaType(MediaType.APPLICATION_JSON, StandardCharsets.UTF_8);

    private final ProfileService profileService;
    private final AuthCookieFactory authCookieFactory;

    public ProfileController(ProfileService profileService, AuthCookieFactory authCookieFactory) {
        this.profileService = profileService;
        this.authCookieFactory = authCookieFactory;
    }

    @GetMapping
    @Operation(summary = "Get the authenticated user's profile")
    public ResponseEntity<ProfileResponse> getProfile(@AuthenticationPrincipal UUID userId) {
        return ResponseEntity.ok(profileService.getProfile(userId));
    }

    @PatchMapping
    @Operation(summary = "Update the authenticated user's profile")
    public ResponseEntity<ProfileResponse> updateProfile(
            @AuthenticationPrincipal UUID userId,
            @Valid @RequestBody UpdateProfileRequest request
    ) {
        return ResponseEntity.ok(profileService.updateProfile(userId, request));
    }

    @PatchMapping("/password")
    @Operation(summary = "Change the authenticated user's password")
    public ResponseEntity<Void> changePassword(
            @AuthenticationPrincipal UUID userId,
            @Valid @RequestBody ChangePasswordRequest request,
            HttpServletRequest httpRequest
    ) {
        String refreshedAccessToken = profileService.changePassword(userId, request);
        ResponseCookie refreshedCookie = authCookieFactory.createAccessTokenCookie(
                refreshedAccessToken,
                httpRequest.isSecure()
        );
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, refreshedCookie.toString())
                .build();
    }

    @GetMapping("/export")
    @Operation(summary = "Export the authenticated user's personal data")
    public ResponseEntity<ProfileExportResponse> exportData(@AuthenticationPrincipal UUID userId) {
        ProfileExportResponse exportData = profileService.exportUserData(userId);
        ContentDisposition contentDisposition = ContentDisposition.attachment()
                .filename(EXPORT_FILENAME)
                .build();

        return ResponseEntity.ok()
                .contentType(APPLICATION_JSON_UTF8)
                .header(HttpHeaders.CONTENT_DISPOSITION, contentDisposition.toString())
                .body(exportData);
    }

    @DeleteMapping
    @Operation(summary = "Delete the authenticated user's account")
    public ResponseEntity<Void> deleteAccount(
            @AuthenticationPrincipal UUID userId,
            @Valid @RequestBody DeleteAccountRequest request,
            HttpServletRequest httpRequest
    ) {
        profileService.deleteAccount(userId, request);

        ResponseCookie clearAccessCookie = authCookieFactory.clearAccessTokenCookie(httpRequest.isSecure());
        ResponseCookie clearRefreshCookie = authCookieFactory.clearCookie(
                REFRESH_COOKIE_NAME,
                httpRequest.isSecure()
        );

        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, clearAccessCookie.toString())
                .header(HttpHeaders.SET_COOKIE, clearRefreshCookie.toString())
                .build();
    }
}
