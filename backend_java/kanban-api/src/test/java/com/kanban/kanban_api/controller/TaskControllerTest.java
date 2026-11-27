package com.kanban.kanban_api.controller;

import com.kanban.kanban_api.config.SecurityConfig;
import com.kanban.kanban_api.exception.ColumnNotFoundException;
import com.kanban.kanban_api.exception.GlobalExceptionHandler;
import com.kanban.kanban_api.exception.InvalidTaskException;
import com.kanban.kanban_api.exception.ProjectNotFoundException;
import com.kanban.kanban_api.exception.TaskNotFoundException;
import com.kanban.kanban_api.model.dto.CreateTaskRequest;
import com.kanban.kanban_api.model.dto.TaskResponse;
import com.kanban.kanban_api.model.dto.UpdateTaskRequest;
import com.kanban.kanban_api.model.dto.UpdateTaskStatusRequest;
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

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Unauthorized Edit"
                                }
                                """))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(UUID.randomUUID())))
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

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "cross-site")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Blocked edit"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "cross-site")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));

        mockMvc.perform(delete("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "cross-site"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));
    }

    @Test
    void updateTaskShouldReturnOkWithSnakeCaseResponseAndTrackPresentFields() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID columnId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-27T12:00:00Z");
        Instant dueDate = Instant.parse("2026-12-31T23:59:59Z");
        stubValidToken(userId);

        when(taskService.updateTask(eq(userId), eq(taskId), any(UpdateTaskRequest.class)))
                .thenReturn(new TaskResponse(
                        taskId,
                        columnId,
                        projectId,
                        "Updated title",
                        null,
                        TaskPriority.LOW,
                        dueDate,
                        userId,
                        now,
                        now
                ));

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "  Updated title  ",
                                  "description": null,
                                  "priority": "LOW",
                                  "due_date": "2026-12-31T23:59:59Z",
                                  "assigned_to": "%s"
                                }
                                """.formatted(userId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(taskId.toString()))
                .andExpect(jsonPath("$.column_id").value(columnId.toString()))
                .andExpect(jsonPath("$.project_id").value(projectId.toString()))
                .andExpect(jsonPath("$.title").value("Updated title"))
                .andExpect(jsonPath("$.description").doesNotExist())
                .andExpect(jsonPath("$.priority").value("LOW"))
                .andExpect(jsonPath("$.due_date").value("2026-12-31T23:59:59Z"))
                .andExpect(jsonPath("$.assigned_to").value(userId.toString()));

        ArgumentCaptor<UpdateTaskRequest> captor = ArgumentCaptor.forClass(UpdateTaskRequest.class);
        verify(taskService).updateTask(eq(userId), eq(taskId), captor.capture());
        UpdateTaskRequest captured = captor.getValue();
        assertThat(captured.title().isPresent()).isTrue();
        assertThat(captured.title().get()).isEqualTo("Updated title");
        assertThat(captured.description().isPresent()).isTrue();
        assertThat(captured.description().get()).isNull();
        assertThat(captured.priority().isPresent()).isTrue();
        assertThat(captured.priority().get()).isEqualTo(TaskPriority.LOW);
        assertThat(captured.dueDate().isPresent()).isTrue();
        assertThat(captured.dueDate().get()).isEqualTo(dueDate);
        assertThat(captured.assignedTo().isPresent()).isTrue();
        assertThat(captured.assignedTo().get()).isEqualTo(userId);
    }

    @Test
    void updateTaskShouldPreserveOmittedFieldsAndRejectUnknownFields() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID columnId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-27T12:00:00Z");
        stubValidToken(userId);

        when(taskService.updateTask(eq(userId), eq(taskId), any(UpdateTaskRequest.class)))
                .thenReturn(new TaskResponse(
                        taskId, columnId, projectId, "Existing title", "Only desc", TaskPriority.MEDIUM, null, null, now, now
                ));

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "description": "Only desc"
                                }
                                """))
                .andExpect(status().isOk());

        ArgumentCaptor<UpdateTaskRequest> captor = ArgumentCaptor.forClass(UpdateTaskRequest.class);
        verify(taskService).updateTask(eq(userId), eq(taskId), captor.capture());
        UpdateTaskRequest captured = captor.getValue();
        assertThat(captured.title().isPresent()).isFalse();
        assertThat(captured.description().isPresent()).isTrue();
        assertThat(captured.description().get()).isEqualTo("Only desc");
        assertThat(captured.priority().isPresent()).isFalse();
        assertThat(captured.dueDate().isPresent()).isFalse();
        assertThat(captured.assignedTo().isPresent()).isFalse();

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "description": "Only desc",
                                  "columnId": "%s"
                                }
                                """.formatted(columnId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Only title, description, priority, due_date, and assigned_to can be updated"));
    }

    @Test
    void updateTaskShouldValidateLengthsAndMapServiceExceptionsAndInvalidUuid() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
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

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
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

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": null
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Task title is required and must be non-empty"));

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "description": "%s"
                                }
                                """.formatted("a".repeat(2001))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Task description must not exceed 2000 characters"));

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Only title, description, priority, due_date, and assigned_to can be updated"));

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "priority": "CRITICAL"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Priority must be one of: LOW, MEDIUM, HIGH, URGENT"));

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "dueDate": "not-a-date"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Due date must be a valid ISO date string"));

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "assignedTo": "not-a-uuid"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Assigned user ID must be a valid UUID"));

        when(taskService.updateTask(eq(userId), eq(taskId), any(UpdateTaskRequest.class)))
                .thenThrow(new TaskNotFoundException());

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Valid"
                                }
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Task not found"));

        mockMvc.perform(patch("/api/tasks/not-a-uuid")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Valid"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid id format"));

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("[]"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Request body is missing or malformed"));
    }

    @Test
    void updateTaskStatusShouldReturnOkAndAcceptCamelAndSnakeCaseColumnId() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID targetColumnId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-27T12:00:00Z");
        stubValidToken(userId);

        when(taskService.updateTaskStatus(eq(userId), eq(taskId), any(UpdateTaskStatusRequest.class)))
                .thenReturn(new TaskResponse(
                        taskId, targetColumnId, projectId, "Moved task", null, TaskPriority.MEDIUM, null, null, now, now
                ));

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(targetColumnId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(taskId.toString()))
                .andExpect(jsonPath("$.column_id").value(targetColumnId.toString()))
                .andExpect(jsonPath("$.project_id").value(projectId.toString()));

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "column_id": "%s"
                                }
                                """.formatted(targetColumnId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.column_id").value(targetColumnId.toString()));

        ArgumentCaptor<UpdateTaskStatusRequest> captor = ArgumentCaptor.forClass(UpdateTaskStatusRequest.class);
        verify(taskService, org.mockito.Mockito.times(2)).updateTaskStatus(eq(userId), eq(taskId), captor.capture());
        assertThat(captor.getAllValues())
                .extracting(UpdateTaskStatusRequest::columnId)
                .containsExactly(targetColumnId.toString(), targetColumnId.toString());
    }

    @Test
    void updateTaskStatusShouldValidateColumnIdAndMapServiceExceptionsAndInvalidUuid() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID targetColumnId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Column ID is required"));

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "   "
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Column ID is required"));

        when(taskService.updateTaskStatus(eq(userId), eq(taskId), any(UpdateTaskStatusRequest.class)))
                .thenThrow(new InvalidTaskException("Target column does not belong to the same project"));

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(targetColumnId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Target column does not belong to the same project"));

        when(taskService.updateTaskStatus(eq(userId), eq(taskId), any(UpdateTaskStatusRequest.class)))
                .thenThrow(new TaskNotFoundException());

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(targetColumnId)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Task not found"));

        when(taskService.updateTaskStatus(eq(userId), eq(taskId), any(UpdateTaskStatusRequest.class)))
                .thenThrow(new ColumnNotFoundException("Target column not found"));

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(targetColumnId)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Target column not found"));

        mockMvc.perform(patch("/api/tasks/not-a-uuid/status")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(targetColumnId)))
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
