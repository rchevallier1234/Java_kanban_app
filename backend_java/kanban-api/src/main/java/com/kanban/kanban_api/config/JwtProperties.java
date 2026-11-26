package com.kanban.kanban_api.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

@ConfigurationProperties(prefix = "app.jwt")
public record JwtProperties(
        String secret,
        String issuer,
        String audience,
        Duration expiration
) {
    public JwtProperties {
        if (issuer == null || issuer.isBlank()) {
            issuer = "todo-app";
        }
        if (audience == null || audience.isBlank()) {
            audience = "todo-app-web";
        }
        if (expiration == null || expiration.isZero() || expiration.isNegative()) {
            expiration = Duration.ofHours(1);
        }
    }
}
