package com.kanban.kanban_api.security;

import com.kanban.kanban_api.config.JwtProperties;
import org.springframework.http.ResponseCookie;

public class AuthCookieFactory {

    private final JwtProperties jwtProperties;

    public AuthCookieFactory(JwtProperties jwtProperties) {
        this.jwtProperties = jwtProperties;
    }

    public ResponseCookie createAccessTokenCookie(String accessToken, boolean secure) {
        return ResponseCookie.from(JwtAuthenticationFilter.ACCESS_TOKEN_COOKIE_NAME, accessToken)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Lax")
                .maxAge(jwtProperties.expiration())
                .path("/")
                .build();
    }

    public ResponseCookie clearAccessTokenCookie(boolean secure) {
        return clearCookie(JwtAuthenticationFilter.ACCESS_TOKEN_COOKIE_NAME, secure);
    }

    public ResponseCookie clearCookie(String cookieName, boolean secure) {
        return ResponseCookie.from(cookieName, "")
                .httpOnly(true)
                .secure(secure)
                .sameSite("Lax")
                .maxAge(0)
                .path("/")
                .build();
    }
}
