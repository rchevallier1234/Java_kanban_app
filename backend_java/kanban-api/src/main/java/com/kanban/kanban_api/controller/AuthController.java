package com.kanban.kanban_api.controller;

import com.kanban.kanban_api.model.dto.LoginRequest;
import com.kanban.kanban_api.model.dto.LoginResponse;
import com.kanban.kanban_api.model.dto.MeResponse;
import com.kanban.kanban_api.model.dto.RegisterRequest;
import com.kanban.kanban_api.model.dto.RegisterResponse;
import com.kanban.kanban_api.security.AuthCookieFactory;
import com.kanban.kanban_api.security.JwtAuthenticationFilter;
import com.kanban.kanban_api.service.AuthService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
@Tag(name = "Authentication", description = "User registration, login, session check and logout")
public class AuthController {

    public static final String AUTH_COOKIE_NAME = JwtAuthenticationFilter.ACCESS_TOKEN_COOKIE_NAME;

    private final AuthService authService;
    private final AuthCookieFactory authCookieFactory;

    public AuthController(AuthService authService, AuthCookieFactory authCookieFactory) {
        this.authService = authService;
        this.authCookieFactory = authCookieFactory;
    }

    @PostMapping("/register")
    @Operation(summary = "Create a user account")
    @SecurityRequirements
    public ResponseEntity<RegisterResponse> registerUser(@Valid @RequestBody RegisterRequest request) {
        RegisterResponse response = authService.registerUser(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(response);
    }

    @PostMapping("/login")
    @Operation(summary = "Log in")
    @SecurityRequirements
    public ResponseEntity<LoginResponse> loginUser(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest httpRequest
    ) {
        AuthService.LoginResult result = authService.loginUser(request);
        ResponseCookie cookie = authCookieFactory.createAccessTokenCookie(
                result.accessToken(),
                httpRequest.isSecure()
        );

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(result.response());
    }

    @PostMapping("/logout")
    @Operation(summary = "Log out")
    @SecurityRequirements
    public ResponseEntity<Void> logoutUser(
            @AuthenticationPrincipal UUID userId,
            HttpServletRequest httpRequest
    ) {
        if (userId != null) {
            authService.logoutUser(userId);
        }
        ResponseCookie clearCookie = authCookieFactory.clearAccessTokenCookie(httpRequest.isSecure());
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, clearCookie.toString())
                .build();
    }

    @GetMapping("/me")
    @Operation(summary = "Get the currently authenticated user's ID")
    public ResponseEntity<MeResponse> getCurrentUser(@AuthenticationPrincipal UUID userId) {
        return ResponseEntity.ok(new MeResponse(userId));
    }
}
