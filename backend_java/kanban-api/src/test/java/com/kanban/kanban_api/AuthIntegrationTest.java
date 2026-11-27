package com.kanban.kanban_api;

import com.kanban.kanban_api.repository.UserRepository;
import com.kanban.kanban_api.service.TokenService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class AuthIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private TokenService tokenService;

    @BeforeEach
    void cleanUp() {
        userRepository.deleteAll();
    }

    @Test
    void registerThenLoginShouldPersistUserAndIssueValidJwtCookie() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "Alice@Example.com",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE))
                .andExpect(jsonPath("$.user.id").isNotEmpty())
                .andExpect(jsonPath("$.user.email").value("alice@example.com"))
                .andExpect(jsonPath("$.user.createdAt").doesNotExist());

        var persistedUser = userRepository.findByEmail("alice@example.com").orElseThrow();
        assertThat(persistedUser.getId().version()).isEqualTo(7);
        assertThat(persistedUser.getCreatedAt()).isNotNull();
        assertThat(persistedUser.getUpdatedAt()).isNotNull();
        assertThat(persistedUser.getPasswordHash()).isNotEqualTo("LongPassword1234!");

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "AnotherLongPassword123!"
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("An account already exists with this email"));

        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "ALICE@example.com",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("access_token=")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("HttpOnly")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("SameSite=Lax")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=3600")))
                .andExpect(jsonPath("$.user.id").value(persistedUser.getId().toString()))
                .andExpect(jsonPath("$.user.email").value("alice@example.com"))
                .andExpect(jsonPath("$.user.createdAt").isNotEmpty())
                .andReturn();

        String setCookie = loginResult.getResponse().getHeader(HttpHeaders.SET_COOKIE);
        assertThat(setCookie).isNotNull();
        String jwtToken = setCookie.split(";", 2)[0].substring("access_token=".length());

        Jwt decoded = tokenService.verifyAccessToken(jwtToken);
        assertThat(decoded.getSubject()).isEqualTo(persistedUser.getId().toString());
        assertThat(decoded.getClaimAsString("iss")).isEqualTo("todo-app");
        assertThat(decoded.getAudience()).containsExactly("todo-app-web");

        mockMvc.perform(get("/api/auth/me").cookie(new Cookie("access_token", jwtToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(persistedUser.getId().toString()));

        mockMvc.perform(post("/api/auth/logout")
                        .cookie(new Cookie("access_token", jwtToken))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("access_token=;")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));

        // Logged-out JWT must be revoked server-side immediately (cookie and Bearer header)
        assertThat(userRepository.findTokenVersionById(persistedUser.getId())).contains(1L);

        mockMvc.perform(get("/api/auth/me").cookie(new Cookie("access_token", jwtToken)))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtToken))
                .andExpect(status().isUnauthorized());

        // Subsequent login issues a new valid token; replaying the old revoked token to /logout must not revoke the new one
        MvcResult reLoginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isOk())
                .andReturn();

        String refreshedSetCookie = reLoginResult.getResponse().getHeader(HttpHeaders.SET_COOKIE);
        assertThat(refreshedSetCookie).isNotNull();
        String newJwtToken = refreshedSetCookie.split(";", 2)[0].substring("access_token=".length());

        mockMvc.perform(post("/api/auth/logout")
                        .cookie(new Cookie("access_token", jwtToken))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/auth/me").cookie(new Cookie("access_token", newJwtToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(persistedUser.getId().toString()));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "WrongPassword123!"
                                }
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Invalid email or password"));
    }
}
