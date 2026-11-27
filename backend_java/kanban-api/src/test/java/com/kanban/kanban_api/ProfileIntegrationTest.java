package com.kanban.kanban_api;

import com.kanban.kanban_api.repository.UserRepository;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ProfileIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @BeforeEach
    void cleanUp() {
        userRepository.deleteAll();
    }

    @Test
    void fullProfileLifecycleShouldWorkWithJwtCookie() throws Exception {
        mockMvc.perform(get("/api/profile"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isCreated());

        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice@example.com",
                                  "password": "LongPassword1234!"
                                }
                                """))
                .andExpect(status().isOk())
                .andReturn();

        String setCookie = loginResult.getResponse().getHeader(HttpHeaders.SET_COOKIE);
        assertThat(setCookie).isNotNull();
        String jwtToken = setCookie.split(";", 2)[0].substring("access_token=".length());
        Cookie authCookie = new Cookie("access_token", jwtToken);

        var persistedUser = userRepository.findByEmail("alice@example.com").orElseThrow();

        mockMvc.perform(get("/api/profile").cookie(authCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.id").value(persistedUser.getId().toString()))
                .andExpect(jsonPath("$.user.displayName").value(nullValue()))
                .andExpect(jsonPath("$.user.email").value("alice@example.com"))
                .andExpect(jsonPath("$.user.createdAt").isNotEmpty())
                .andExpect(jsonPath("$.user.updatedAt").isNotEmpty());

        mockMvc.perform(patch("/api/profile")
                        .cookie(authCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "displayName": "Alice Dupont",
                                  "email": "Alice.Dupont@Example.com"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.displayName").value("Alice Dupont"))
                .andExpect(jsonPath("$.user.email").value("alice.dupont@example.com"));

        MvcResult changePasswordResult = mockMvc.perform(patch("/api/profile/password")
                        .cookie(authCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "LongPassword1234!",
                                  "newPassword": "NewSecurePassword567!"
                                }
                                """))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("access_token=")))
                .andReturn();

        // Previous JWT issued before the password change must be invalidated immediately
        mockMvc.perform(get("/api/profile").cookie(authCookie))
                .andExpect(status().isUnauthorized());

        String refreshedSetCookie = changePasswordResult.getResponse().getHeader(HttpHeaders.SET_COOKIE);
        assertThat(refreshedSetCookie).isNotNull();
        String refreshedJwtToken = refreshedSetCookie.split(";", 2)[0].substring("access_token=".length());
        Cookie refreshedAuthCookie = new Cookie("access_token", refreshedJwtToken);

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "alice.dupont@example.com",
                                  "password": "NewSecurePassword567!"
                                }
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/profile/export").cookie(refreshedAuthCookie))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"personal-data.json\""))
                .andExpect(jsonPath("$.exportedAt").isNotEmpty())
                .andExpect(jsonPath("$.profile.displayName").value("Alice Dupont"))
                .andExpect(jsonPath("$.profile.email").value("alice.dupont@example.com"))
                .andExpect(jsonPath("$.projects").isArray());

        mockMvc.perform(delete("/api/profile")
                        .cookie(refreshedAuthCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "password": "NewSecurePassword567!"
                                }
                                """))
                .andExpect(status().isNoContent())
                .andExpect(header().stringValues(HttpHeaders.SET_COOKIE, hasItem(allOf(
                        containsString("access_token=;"),
                        containsString("Max-Age=0")
                ))))
                .andExpect(header().stringValues(HttpHeaders.SET_COOKIE, hasItem(allOf(
                        containsString("refresh_token=;"),
                        containsString("Max-Age=0")
                ))));

        assertThat(userRepository.findById(persistedUser.getId())).isEmpty();

        mockMvc.perform(get("/api/profile").cookie(refreshedAuthCookie))
                .andExpect(status().isUnauthorized());
    }
}
