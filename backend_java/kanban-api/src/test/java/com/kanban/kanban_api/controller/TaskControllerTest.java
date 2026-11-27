package com.kanban.kanban_api.controller;

import com.kanban.kanban_api.config.SecurityConfig;
import com.kanban.kanban_api.exception.GlobalExceptionHandler;
import com.kanban.kanban_api.exception.InvalidTaskException;
import com.kanban.kanban_api.exception.ProjectNotFoundException;
import com.kanban.kanban_api.exception.TaskNotFoundException;
import com.kanban.kanban_api.model.dto.CreateTaskRequest;
import com.kanban.kanban_api.model.dto.TaskResponse;
import com.kanban.kanban_api.model.enums.TaskPriority;
import com.kanban.kanban_api.repository.UserRepository;
import com.kanban.kanban_api.service.TaskService;
import com.kanban.kanban_api.service.TokenService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(TaskController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class TaskControllerTest {

    private static final String ACCESS_TOKEN = "valid-jwt-token";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private TaskService taskService;

    @MockitoBean
    private TokenService tokenService;

    @MockitoBean
    private UserRepository userRepository;

    @Test
    void taskEndpointsShouldReturnUnauthorizedWithoutCookie() throws Exception {
        UUID projectId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();

        mockMvc.perform(post("/api/projects/{projectId}/tasks", projectId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Unauthorized Task"
                                }
                                """))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(delete("/api/tasks/{id}", taskId))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void createTaskShouldReturnCreatedWithSnakeCaseResponse() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID columnId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-27T12:00:00Z");
        Instant dueDate = Instant.parse("2026-12-31T23:59:59Z");
        stubValidToken(userId);

        when(taskService.createTask(eq(userId), eq(projectId), any(CreateTaskRequest.class)))
                .thenReturn(new TaskResponse(
                        taskId,
                        columnId,
                        projectId,
                        "Implement task routes",
                        "Create and delete endpoints",
                        TaskPriority.HIGH,
                        dueDate,
                        userId,
                        now,
                        now
                ));

        mockMvc.perform(post("/api/projects/{projectId}/tasks", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Implement task routes",
                                  "description": "Create and delete endpoints",
                                  "columnId": "%s",
                                  "priority": "HIGH",
                                  "dueDate": "2026-12-31T23:59:59.000Z",
                                  "assignedTo": "%s"
                                }
                                """.formatted(columnId, userId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(taskId.toString()))
                .andExpect(jsonPath("$.column_id").value(columnId.toString()))
                .andExpect(jsonPath("$.project_id").value(projectId.toString()))
                .andExpect(jsonPath("$.title").value("Implement task routes"))
                .andExpect(jsonPath("$.description").value("Create and delete endpoints"))
                .andExpect(jsonPath("$.priority").value("HIGH"))
                .andExpect(jsonPath("$.due_date").value("2026-12-31T23:59:59Z"))
                .andExpect(jsonPath("$.assigned_to").value(userId.toString()));
    }

    @Test
    void createTaskShouldAcceptSnakeCaseRequestAliases() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID columnId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-27T12:00:00Z");
        Instant dueDate = Instant.parse("2026-12-31T23:59:59Z");
        stubValidToken(userId);

        when(taskService.createTask(eq(userId), eq(projectId), any(CreateTaskRequest.class)))
                .thenReturn(new TaskResponse(
                        taskId, columnId, projectId, "Snake case task", null, TaskPriority.URGENT, dueDate, userId, now, now
                ));

        mockMvc.perform(post("/api/projects/{projectId}/tasks", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Snake case task",
                                  "column_id": "%s",
                                  "priority": "URGENT",
                                  "due_date": "2026-12-31T23:59:59Z",
                                  "assigned_to": "%s"
                                }
                                """.formatted(columnId, userId)))
                .andExpect(status().isCreated());

        ArgumentCaptor<CreateTaskRequest> captor = ArgumentCaptor.forClass(CreateTaskRequest.class);
        verify(taskService).createTask(eq(userId), eq(projectId), captor.capture());
        CreateTaskRequest captured = captor.getValue();
        assertThat(captured.columnId()).isEqualTo(columnId.toString());
        assertThat(captured.dueDate()).isEqualTo("2026-12-31T23:59:59Z");
        assertThat(captured.assignedTo()).isEqualTo(userId.toString());
    }

    @Test
    void createTaskShouldReturnBadRequestWhenTitleMissingOrBlankOrTooLong() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(post("/api/projects/{projectId}/tasks", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "   "
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Task title is required and must be non-empty"));

        mockMvc.perform(post("/api/projects/{projectId}/tasks", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "%s"
                                }
                                """.formatted("a".repeat(256))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Task title must not exceed 255 characters"));
    }

    @Test
    void createTaskShouldMapServiceExceptionsAndInvalidProjectUuid() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        stubValidToken(userId);

        when(taskService.createTask(eq(userId), eq(projectId), any(CreateTaskRequest.class)))
                .thenThrow(new ProjectNotFoundException());

        mockMvc.perform(post("/api/projects/{projectId}/tasks", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Valid task"
                                }
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Project not found"));

        when(taskService.createTask(eq(userId), eq(projectId), any(CreateTaskRequest.class)))
                .thenThrow(new InvalidTaskException("Assigned user is not a member of this project"));

        mockMvc.perform(post("/api/projects/{projectId}/tasks", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Valid task"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Assigned user is not a member of this project"));

        mockMvc.perform(post("/api/projects/not-a-uuid/tasks")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Valid task"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid projectId format"));
    }

    @Test
    void deleteTaskShouldReturnNoContentOnSuccess() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        stubValidToken(userId);
        doNothing().when(taskService).deleteTask(userId, taskId);

        mockMvc.perform(delete("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent())
                .andExpect(content().string(""));

        verify(taskService).deleteTask(userId, taskId);
    }

    @Test
    void deleteTaskShouldReturnNotFoundAndBadRequestOnInvalidUuid() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        stubValidToken(userId);
        doThrow(new TaskNotFoundException()).when(taskService).deleteTask(userId, taskId);

        mockMvc.perform(delete("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Task not found"));

        mockMvc.perform(delete("/api/tasks/not-a-uuid")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid id format"));
    }

    @Test
    void taskEndpointsShouldBlockCrossSiteRequests() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(post("/api/projects/{projectId}/tasks", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "cross-site")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Blocked task"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));

        mockMvc.perform(delete("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "cross-site"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));
    }

    @Test
    void updateTaskRoutesShouldNotBeExposed() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Should not exist"
                                }
                                """))
                .andExpect(status().isMethodNotAllowed());

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isNotFound());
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
