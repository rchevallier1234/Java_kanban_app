package com.kanban.kanban_api.controller;

import com.kanban.kanban_api.config.SecurityConfig;
import com.kanban.kanban_api.exception.ColumnNotEmptyException;
import com.kanban.kanban_api.exception.ColumnNotFoundException;
import com.kanban.kanban_api.exception.GlobalExceptionHandler;
import com.kanban.kanban_api.exception.InvalidColumnException;
import com.kanban.kanban_api.exception.ProjectNotFoundException;
import com.kanban.kanban_api.model.dto.ColumnSummaryResponse;
import com.kanban.kanban_api.model.dto.CreateColumnRequest;
import com.kanban.kanban_api.model.dto.RenameColumnRequest;
import com.kanban.kanban_api.model.dto.ReorderColumnsRequest;
import com.kanban.kanban_api.repository.UserRepository;
import com.kanban.kanban_api.service.ColumnService;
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
import java.util.List;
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

@WebMvcTest(ColumnController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class ColumnControllerTest {

    private static final String ACCESS_TOKEN = "valid-jwt-token";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ColumnService columnService;

    @MockitoBean
    private TokenService tokenService;

    @MockitoBean
    private UserRepository userRepository;

    @Test
    void columnEndpointsShouldReturnUnauthorizedWithoutCookie() throws Exception {
        UUID projectId = UUID.randomUUID();
        UUID columnId = UUID.randomUUID();

        mockMvc.perform(post("/api/projects/{projectId}/columns", projectId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "QA"
                                }
                                """))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(patch("/api/columns/{id}", columnId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Renamed"
                                }
                                """))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(patch("/api/projects/{projectId}/columns/reorder", projectId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columns": [{ "id": "%s", "order_index": 0 }]
                                }
                                """.formatted(columnId)))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(delete("/api/columns/{id}", columnId))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void columnEndpointsShouldBlockCrossSiteRequests() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID columnId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(post("/api/projects/{projectId}/columns", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "cross-site")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Blocked"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));

        mockMvc.perform(patch("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "cross-site")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Blocked"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));

        mockMvc.perform(patch("/api/projects/{projectId}/columns/reorder", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "cross-site")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnIds": ["%s"]
                                }
                                """.formatted(columnId)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));

        mockMvc.perform(delete("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "cross-site"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Cross-site request blocked"));
    }

    @Test
    void createColumnShouldReturnCreatedWithSnakeCaseResponseAndAcceptOrderIndexAlias() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID columnId = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-27T12:00:00Z");
        stubValidToken(userId);

        when(columnService.createColumn(eq(userId), eq(projectId), any(CreateColumnRequest.class)))
                .thenReturn(new ColumnSummaryResponse(columnId, projectId, "QA Review", 3, now));

        mockMvc.perform(post("/api/projects/{projectId}/columns", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "  QA Review  ",
                                  "order_index": 3
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(columnId.toString()))
                .andExpect(jsonPath("$.project_id").value(projectId.toString()))
                .andExpect(jsonPath("$.name").value("QA Review"))
                .andExpect(jsonPath("$.order_index").value(3))
                .andExpect(jsonPath("$.created_at").value("2026-11-27T12:00:00Z"))
                .andExpect(jsonPath("$.tasks").doesNotExist());

        ArgumentCaptor<CreateColumnRequest> captor = ArgumentCaptor.forClass(CreateColumnRequest.class);
        verify(columnService).createColumn(eq(userId), eq(projectId), captor.capture());
        assertThat(captor.getValue().name()).isEqualTo("QA Review");
        assertThat(captor.getValue().orderIndex()).isEqualTo(3);
    }

    @Test
    void createColumnShouldValidatePayloadAndMapServiceExceptionsAndInvalidUuid() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        stubValidToken(userId);

        mockMvc.perform(post("/api/projects/{projectId}/columns", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "   "
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Column name is required and must be non-empty"));

        mockMvc.perform(post("/api/projects/{projectId}/columns", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Valid",
                                  "order_index": -2
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Order index must be a non-negative integer"));

        mockMvc.perform(post("/api/projects/{projectId}/columns", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Valid",
                                  "order_index": "bad"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Order index must be a non-negative integer"));

        when(columnService.createColumn(eq(userId), eq(projectId), any(CreateColumnRequest.class)))
                .thenThrow(new ProjectNotFoundException());

        mockMvc.perform(post("/api/projects/{projectId}/columns", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Valid"
                                }
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Project not found"));

        mockMvc.perform(post("/api/projects/not-a-uuid/columns")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Valid"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid projectId format"));
    }

    @Test
    void renameColumnShouldReturnOkAndRejectBlankOrUnknownFields() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID columnId = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-27T12:00:00Z");
        stubValidToken(userId);

        when(columnService.renameColumn(eq(userId), eq(columnId), any(RenameColumnRequest.class)))
                .thenReturn(new ColumnSummaryResponse(columnId, projectId, "Backlog", 0, now));

        mockMvc.perform(patch("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "  Backlog  "
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(columnId.toString()))
                .andExpect(jsonPath("$.project_id").value(projectId.toString()))
                .andExpect(jsonPath("$.name").value("Backlog"))
                .andExpect(jsonPath("$.order_index").value(0));

        mockMvc.perform(patch("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "   "
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Column name is required and must be non-empty"));

        mockMvc.perform(patch("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "order_index": 2
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Only name can be updated"));

        mockMvc.perform(patch("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Valid",
                                  "project_id": "%s"
                                }
                                """.formatted(projectId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Only name can be updated"));

        when(columnService.renameColumn(eq(userId), eq(columnId), any(RenameColumnRequest.class)))
                .thenThrow(new ColumnNotFoundException());

        mockMvc.perform(patch("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Backlog"
                                }
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Column not found"));
    }

    @Test
    void reorderColumnsShouldReturnOkAndMapValidationAndNotFoundErrors() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID col1Id = UUID.randomUUID();
        UUID col2Id = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-27T12:00:00Z");
        stubValidToken(userId);

        when(columnService.reorderColumns(eq(userId), eq(projectId), any(ReorderColumnsRequest.class)))
                .thenReturn(List.of(
                        new ColumnSummaryResponse(col2Id, projectId, "Done", 0, now),
                        new ColumnSummaryResponse(col1Id, projectId, "To Do", 1, now)
                ));

        mockMvc.perform(patch("/api/projects/{projectId}/columns/reorder", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columns": [
                                    { "id": "%s", "order_index": 0 },
                                    { "id": "%s", "order_index": 1 }
                                  ]
                                }
                                """.formatted(col2Id, col1Id)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(col2Id.toString()))
                .andExpect(jsonPath("$[0].order_index").value(0))
                .andExpect(jsonPath("$[1].id").value(col1Id.toString()))
                .andExpect(jsonPath("$[1].order_index").value(1));

        when(columnService.reorderColumns(eq(userId), eq(projectId), any(ReorderColumnsRequest.class)))
                .thenThrow(new InvalidColumnException("Duplicate column ID in reorder list"));

        mockMvc.perform(patch("/api/projects/{projectId}/columns/reorder", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnIds": ["%s", "%s"]
                                }
                                """.formatted(col1Id, col1Id)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Duplicate column ID in reorder list"));

        when(columnService.reorderColumns(eq(userId), eq(projectId), any(ReorderColumnsRequest.class)))
                .thenThrow(new ProjectNotFoundException());

        mockMvc.perform(patch("/api/projects/{projectId}/columns/reorder", projectId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnIds": ["%s"]
                                }
                                """.formatted(col1Id)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Project not found"));
    }

    @Test
    void deleteColumnShouldForwardQueryAndBodyOptionsAndMapErrorStatuses() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID columnId = UUID.randomUUID();
        UUID targetColumnId = UUID.randomUUID();
        stubValidToken(userId);
        doNothing().when(columnService).deleteColumn(userId, columnId, null, false);

        mockMvc.perform(delete("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent())
                .andExpect(content().string(""));

        verify(columnService).deleteColumn(userId, columnId, null, false);

        mockMvc.perform(delete("/api/columns/{id}", columnId)
                        .queryParam("moveToColumnId", targetColumnId.toString())
                        .queryParam("cascade", "true")
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent());

        verify(columnService).deleteColumn(userId, columnId, targetColumnId.toString(), true);

        mockMvc.perform(delete("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "moveToColumnId": "%s",
                                  "cascade": false
                                }
                                """.formatted(targetColumnId)))
                .andExpect(status().isNoContent());

        verify(columnService).deleteColumn(userId, columnId, targetColumnId.toString(), false);

        doThrow(new ColumnNotEmptyException())
                .when(columnService).deleteColumn(userId, columnId, null, false);

        mockMvc.perform(delete("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value(ColumnNotEmptyException.DEFAULT_MESSAGE));

        doThrow(new InvalidColumnException("Project must keep at least one column"))
                .when(columnService).deleteColumn(userId, columnId, null, false);

        mockMvc.perform(delete("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Project must keep at least one column"));

        doThrow(new ColumnNotFoundException())
                .when(columnService).deleteColumn(userId, columnId, null, false);

        mockMvc.perform(delete("/api/columns/{id}", columnId)
                        .cookie(new Cookie("access_token", ACCESS_TOKEN))
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Column not found"));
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
