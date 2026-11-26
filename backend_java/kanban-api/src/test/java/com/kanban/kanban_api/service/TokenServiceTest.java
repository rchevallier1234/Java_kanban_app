package com.kanban.kanban_api.service;

import com.kanban.kanban_api.config.JwtProperties;
import com.kanban.kanban_api.model.entity.User;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TokenServiceTest {

    private static final String VALID_SECRET = "test-jwt-secret-key-with-at-least-32-bytes";

    @Test
    void createAndVerifyAccessTokenShouldMatchJsClaims() {
        JwtProperties properties = new JwtProperties(
                VALID_SECRET,
                "todo-app",
                "todo-app-web",
                Duration.ofHours(1)
        );
        TokenService tokenService = new TokenService(properties);
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed-password");

        String token = tokenService.createAccessToken(user);
        Jwt decoded = tokenService.verifyAccessToken(token);

        assertThat(decoded.getHeaders().get("alg")).isEqualTo("HS256");
        assertThat(decoded.getSubject()).isEqualTo(userId.toString());
        assertThat(decoded.getClaimAsString("iss")).isEqualTo("todo-app");
        assertThat(decoded.getAudience()).isEqualTo(List.of("todo-app-web"));
        assertThat((Long) decoded.getClaim(TokenService.TOKEN_VERSION_CLAIM)).isEqualTo(0L);
        assertThat(decoded.getIssuedAt()).isNotNull();
        assertThat(decoded.getExpiresAt()).isEqualTo(decoded.getIssuedAt().plus(Duration.ofHours(1)));
    }

    @Test
    void createAccessTokenShouldEmbedUpdatedTokenVersion() {
        TokenService tokenService = new TokenService(new JwtProperties(
                VALID_SECRET,
                "todo-app",
                "todo-app-web",
                Duration.ofHours(1)
        ));
        User user = new User(UUID.randomUUID(), "alice@example.com", "hash");
        user.incrementTokenVersion();

        Jwt decoded = tokenService.verifyAccessToken(tokenService.createAccessToken(user));

        assertThat((Long) decoded.getClaim(TokenService.TOKEN_VERSION_CLAIM)).isEqualTo(1L);
    }

    @Test
    void verifyAccessTokenShouldRejectTokenWithoutExpirationClaim() {
        TokenService tokenService = new TokenService(new JwtProperties(
                VALID_SECRET,
                "todo-app",
                "todo-app-web",
                Duration.ofHours(1)
        ));
        var secretKey = new javax.crypto.spec.SecretKeySpec(
                VALID_SECRET.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                "HmacSHA256"
        );
        var encoder = new org.springframework.security.oauth2.jwt.NimbusJwtEncoder(
                new com.nimbusds.jose.jwk.source.ImmutableSecret<>(secretKey)
        );
        var header = org.springframework.security.oauth2.jwt.JwsHeader.with(
                org.springframework.security.oauth2.jose.jws.MacAlgorithm.HS256
        ).type("JWT").build();
        var claims = org.springframework.security.oauth2.jwt.JwtClaimsSet.builder()
                .issuer("todo-app")
                .subject(UUID.randomUUID().toString())
                .audience(List.of("todo-app-web"))
                .issuedAt(java.time.Instant.now())
                .build();
        String tokenWithoutExp = encoder.encode(
                org.springframework.security.oauth2.jwt.JwtEncoderParameters.from(header, claims)
        ).getTokenValue();

        assertThatThrownBy(() -> tokenService.verifyAccessToken(tokenWithoutExp))
                .isInstanceOf(JwtException.class);
    }

    @Test
    void verifyAccessTokenShouldFailForTokenSignedWithDifferentSecret() {
        TokenService issuerService = new TokenService(new JwtProperties(
                VALID_SECRET,
                "todo-app",
                "todo-app-web",
                Duration.ofHours(1)
        ));
        TokenService verifierService = new TokenService(new JwtProperties(
                "another-secret-key-with-at-least-32-bytes!",
                "todo-app",
                "todo-app-web",
                Duration.ofHours(1)
        ));

        String token = issuerService.createAccessToken(new User(UUID.randomUUID(), "alice@example.com", "hash"));

        assertThatThrownBy(() -> verifierService.verifyAccessToken(token))
                .isInstanceOf(JwtException.class);
    }

    @Test
    void verifyAccessTokenShouldFailWhenIssuerOrAudienceDoesNotMatch() {
        TokenService wrongIssuerService = new TokenService(new JwtProperties(
                VALID_SECRET,
                "other-issuer",
                "todo-app-web",
                Duration.ofHours(1)
        ));
        TokenService wrongAudienceService = new TokenService(new JwtProperties(
                VALID_SECRET,
                "todo-app",
                "other-audience",
                Duration.ofHours(1)
        ));
        TokenService expectedService = new TokenService(new JwtProperties(
                VALID_SECRET,
                "todo-app",
                "todo-app-web",
                Duration.ofHours(1)
        ));

        User user = new User(UUID.randomUUID(), "alice@example.com", "hash");
        String wrongIssuerToken = wrongIssuerService.createAccessToken(user);
        String wrongAudienceToken = wrongAudienceService.createAccessToken(user);

        assertThatThrownBy(() -> expectedService.verifyAccessToken(wrongIssuerToken))
                .isInstanceOf(JwtException.class);
        assertThatThrownBy(() -> expectedService.verifyAccessToken(wrongAudienceToken))
                .isInstanceOf(JwtException.class);
    }

    @Test
    void constructorShouldRejectShortOrBlankSecret() {
        assertThatThrownBy(() -> new TokenService(new JwtProperties("", "todo-app", "todo-app-web", Duration.ofHours(1))))
                .isInstanceOf(IllegalStateException.class);

        assertThatThrownBy(() -> new TokenService(new JwtProperties("too-short", "todo-app", "todo-app-web", Duration.ofHours(1))))
                .isInstanceOf(IllegalStateException.class);
    }
}
