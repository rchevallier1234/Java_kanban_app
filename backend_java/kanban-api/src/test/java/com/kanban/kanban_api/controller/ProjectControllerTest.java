package com.kanban.kanban_api.controller;

import com.kanban.kanban_api.config.SecurityConfig;
import com.kanban.kanban_api.exception.GlobalExceptionHandler;
import com.kanban.kanban_api.exception.InvalidFilterException;
import com.kanban.kanban_api.exception.ProjectNotFoundException;
import com.kanban.kanban_api.model.dto.ColumnResponse;
import com.kanban.kanban_api.model.dto.CreateProjectRequest;
import com.kanban.kanban_api.model.dto.ProjectDetailsResponse;
import com.kanban.kanban_api.model.dto.ProjectMemberResponse;
import com.kanban.kanban_api.model.dto.ProjectSummaryResponse;
import com.kanban.kanban_api.model.dto.TaskResponse;
import com.kanban.kanban_api.model.enums.ProjectRole;
import com.kanban.kanban_api.model.enums.TaskPriority;
import com.kanban.kanban_api.repository.UserRepository;
import com.kanban.kanban_api.service.ProjectService;
import com.kanban.kanban_api.service.TokenService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(ProjectController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class ProjectControllerTest {

    private static final String ACCESS_TOKEN = "valid-jwt-token";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ProjectService projectService;

    @MockitoBean
    private TokenService tokenService;

    @MockitoBean
    private UserRepository userRepository;

    @Test
    void projectsEndpointsShouldReturnUnauthorizedWithoutCookie() throws Exception {
        mockMvc.perform(get("/api/projects"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Roadmap"
                                }
                                """))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void createProjectShouldReturnCreatedWithSnakeCasePayload() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-26T18:00:00Z");
        stubValidToken(userId);
        when(projectService.createProject(eq(userId), any(CreateProjectRequest.class)))
                .thenReturn(new ProjectSummaryResponse(
                        projectId,
                        "Roadmap 2026",
                        "Q1 planning",
                        userId,
                        now,
                        now,
                        ProjectRole.OWNER
                ));

        mockMvc.perform(post("/api/projects")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Roadmap 2026",
                                  "description": "Q1 planning"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(projectId.toString()))
                .andExpect(jsonPath("$.name").value("Roadmap 2026"))
                .andExpect(jsonPath("$.description").value("Q1 planning"))
                .andExpect(jsonPath("$.owner_id").value(userId.toString()))
                .andExpect(jsonPath("$.current_user_role").value("OWNER"));
    }

    @Test
    void createProjectShouldReturnBadRequestWhenNameMissingOrBlank() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(post("/api/projects")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "   ",
                                  "description": "Blank name"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Project name is required and must be non-empty"));
    }

    @Test
    void createProjectShouldBlockCrossSiteRequest() throws Exception {
        UUID userId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(post("/api/projects")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "cross-site")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Roadmap"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));
    }

    @Test
    void getProjectsShouldReturnOkWithList() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-26T18:00:00Z");
        stubValidToken(userId);
        when(projectService.getProjects(userId)).thenReturn(List.of(
                new ProjectSummaryResponse(projectId, "Board A", null, userId, now, now, ProjectRole.OWNER)
        ));

        mockMvc.perform(get("/api/projects")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(projectId.toString()))
                .andExpect(jsonPath("$[0].name").value("Board A"))
                .andExpect(jsonPath("$[0].current_user_role").value("OWNER"));
    }

    @Test
    void getProjectByIdShouldReturnDetailsAndPassQueryFilters() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID colId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-26T18:00:00Z");
        stubValidToken(userId);

        TaskResponse task = new TaskResponse(
                taskId, colId, projectId, "Urgent Task", null, TaskPriority.URGENT, now, userId, now, now
        );
        ColumnResponse column = new ColumnResponse(
                colId, projectId, "To Do", 0, now, List.of(task)
        );
        ProjectMemberResponse member = new ProjectMemberResponse(
                userId, "alice@example.com", "Alice", ProjectRole.OWNER, now
        );
        ProjectDetailsResponse details = new ProjectDetailsResponse(
                projectId, "Board A", "Desc", userId, now, now, ProjectRole.OWNER,
                List.of(column), List.of(member)
        );

        when(projectService.getProjectById(userId, projectId, "URGENT", "2026-11-26"))
                .thenReturn(details);

        mockMvc.perform(get("/api/projects/{id}", projectId)
                        .queryParam("priority", "URGENT")
                        .queryParam("due_date", "2026-11-26")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(projectId.toString()))
                .andExpect(jsonPath("$.columns[0].tasks[0].id").value(taskId.toString()))
                .andExpect(jsonPath("$.columns[0].tasks[0].priority").value("URGENT"))
                .andExpect(jsonPath("$.tasks").doesNotExist())
                .andExpect(jsonPath("$.members[0].displayName").value("Alice"));
    }

    @Test
    void getProjectByIdShouldReturnNotFoundAndBadRequestOnInvalidFilterOrUuid() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        stubValidToken(userId);

        when(projectService.getProjectById(userId, projectId, null, null))
                .thenThrow(new ProjectNotFoundException());

        mockMvc.perform(get("/api/projects/{id}", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Project not found"));

        when(projectService.getProjectById(userId, projectId, "INVALID", null))
                .thenThrow(new InvalidFilterException("Priority filter must be one of: LOW, MEDIUM, HIGH, URGENT"));

        mockMvc.perform(get("/api/projects/{id}", projectId)
                        .queryParam("priority", "INVALID")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Priority filter must be one of: LOW, MEDIUM, HIGH, URGENT"));

        mockMvc.perform(get("/api/projects/not-a-uuid")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid id format"));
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
