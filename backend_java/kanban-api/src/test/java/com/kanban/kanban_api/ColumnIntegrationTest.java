package com.kanban.kanban_api;

import com.jayway.jsonpath.JsonPath;
import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Project;
import com.kanban.kanban_api.model.entity.ProjectMember;
import com.kanban.kanban_api.model.entity.Task;
import com.kanban.kanban_api.model.enums.ProjectRole;
import com.kanban.kanban_api.model.enums.TaskPriority;
import com.kanban.kanban_api.repository.BoardColumnRepository;
import com.kanban.kanban_api.repository.ProjectMemberRepository;
import com.kanban.kanban_api.repository.ProjectRepository;
import com.kanban.kanban_api.repository.TaskRepository;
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

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ColumnIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ProjectRepository projectRepository;

    @Autowired
    private BoardColumnRepository boardColumnRepository;

    @Autowired
    private TaskRepository taskRepository;

    @Autowired
    private ProjectMemberRepository projectMemberRepository;

    @BeforeEach
    void cleanUp() {
        taskRepository.deleteAll();
        boardColumnRepository.deleteAll();
        projectMemberRepository.deleteAll();
        projectRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void fullColumnLifecycleShouldWorkWithCreateRenameReorderDeleteAndPermissions() throws Exception {
        Cookie ownerCookie = registerAndLogin("owner-col@example.com", "LongPassword1234!");
        Cookie editorCookie = registerAndLogin("editor-col@example.com", "LongPassword1234!");
        Cookie outsiderCookie = registerAndLogin("outsider-col@example.com", "LongPassword1234!");

        var editor = userRepository.findByEmail("editor-col@example.com").orElseThrow();

        UUID ownerProjectId = createProject(ownerCookie, "Column Board");
        UUID outsiderProjectId = createProject(outsiderCookie, "Outsider Board");

        List<BoardColumn> initialColumns = boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(ownerProjectId);
        List<BoardColumn> outsiderColumns = boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(outsiderProjectId);
        BoardColumn todoCol = initialColumns.get(0);
        BoardColumn inProgressCol = initialColumns.get(1);
        BoardColumn doneCol = initialColumns.get(2);

        Project persistedProject = projectRepository.findById(ownerProjectId).orElseThrow();
        projectMemberRepository.save(new ProjectMember(persistedProject, editor, ProjectRole.EDITOR));

        // 1. Owner creates a column with auto-incremented order_index (3)
        MvcResult autoColResult = mockMvc.perform(post("/api/projects/{projectId}/columns", ownerProjectId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "  QA Review  "
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("QA Review"))
                .andExpect(jsonPath("$.project_id").value(ownerProjectId.toString()))
                .andExpect(jsonPath("$.order_index").value(3))
                .andExpect(jsonPath("$.created_at").isNotEmpty())
                .andReturn();
        UUID qaColId = UUID.fromString(JsonPath.read(autoColResult.getResponse().getContentAsString(), "$.id"));

        // 2. Editor creates a column with explicit order_index
        MvcResult explicitColResult = mockMvc.perform(post("/api/projects/{projectId}/columns", ownerProjectId)
                        .cookie(editorCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Blocked",
                                  "order_index": 10
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Blocked"))
                .andExpect(jsonPath("$.order_index").value(10))
                .andReturn();
        UUID blockedColId = UUID.fromString(JsonPath.read(explicitColResult.getResponse().getContentAsString(), "$.id"));

        // Outsider cannot create a column
        mockMvc.perform(post("/api/projects/{projectId}/columns", ownerProjectId)
                        .cookie(outsiderCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Forbidden"
                                }
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Project not found"));

        // 3. Editor renames a column; unknown fields rejected; outsider gets 404
        mockMvc.perform(patch("/api/columns/{id}", qaColId)
                        .cookie(editorCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "  Ready for Release  "
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(qaColId.toString()))
                .andExpect(jsonPath("$.name").value("Ready for Release"));

        assertThat(boardColumnRepository.findById(qaColId).orElseThrow().getName()).isEqualTo("Ready for Release");

        mockMvc.perform(patch("/api/columns/{id}", qaColId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "order_index": 1
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Only name can be updated"));

        mockMvc.perform(patch("/api/columns/{id}", qaColId)
                        .cookie(outsiderCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Hacked"
                                }
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Column not found"));

        // 4. Reorder via columns payload and verify GET /api/projects/{id} order
        mockMvc.perform(patch("/api/projects/{projectId}/columns/reorder", ownerProjectId)
                        .cookie(editorCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columns": [
                                    { "id": "%s", "order_index": 0 },
                                    { "id": "%s", "order_index": 1 },
                                    { "id": "%s", "order_index": 2 },
                                    { "id": "%s", "order_index": 3 },
                                    { "id": "%s", "order_index": 4 }
                                  ]
                                }
                                """.formatted(doneCol.getId(), todoCol.getId(), inProgressCol.getId(), qaColId, blockedColId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(5)))
                .andExpect(jsonPath("$[0].id").value(doneCol.getId().toString()))
                .andExpect(jsonPath("$[0].order_index").value(0))
                .andExpect(jsonPath("$[1].id").value(todoCol.getId().toString()))
                .andExpect(jsonPath("$[1].order_index").value(1));

        // Reorder via columnIds payload (frontend format)
        mockMvc.perform(patch("/api/projects/{projectId}/columns/reorder", ownerProjectId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnIds": ["%s", "%s", "%s", "%s", "%s"]
                                }
                                """.formatted(todoCol.getId(), inProgressCol.getId(), qaColId, doneCol.getId(), blockedColId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(todoCol.getId().toString()))
                .andExpect(jsonPath("$[2].id").value(qaColId.toString()));

        mockMvc.perform(get("/api/projects/{id}", ownerProjectId).cookie(ownerCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.columns", hasSize(5)))
                .andExpect(jsonPath("$.columns[0].id").value(todoCol.getId().toString()))
                .andExpect(jsonPath("$.columns[2].name").value("Ready for Release"));

        // Reject foreign column in reorder
        mockMvc.perform(patch("/api/projects/{projectId}/columns/reorder", ownerProjectId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnIds": ["%s", "%s"]
                                }
                                """.formatted(todoCol.getId(), outsiderColumns.getFirst().getId())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Column does not belong to this project"));

        // 5. Delete empty column -> 204 No Content
        mockMvc.perform(delete("/api/columns/{id}", blockedColId)
                        .cookie(editorCookie)
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent());
        assertThat(boardColumnRepository.findById(blockedColId)).isEmpty();

        // 6. Delete non-empty column: 409 without option, 400 on foreign target, 204 when moving tasks (query & body)
        Task movedViaQuery = taskRepository.saveAndFlush(new Task(
                todoCol, persistedProject, "Task moved by query", null, TaskPriority.MEDIUM, null, null
        ));
        Task movedViaBody = taskRepository.saveAndFlush(new Task(
                inProgressCol, persistedProject, "Task moved by body", null, TaskPriority.HIGH, null, null
        ));
        Task cascadedTask = taskRepository.saveAndFlush(new Task(
                boardColumnRepository.findById(qaColId).orElseThrow(),
                persistedProject,
                "Task deleted by cascade",
                null,
                TaskPriority.LOW,
                null,
                null
        ));

        mockMvc.perform(delete("/api/columns/{id}", todoCol.getId())
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("Cannot delete non-empty column without specifying moveToColumnId or cascade"));

        mockMvc.perform(delete("/api/columns/{id}", todoCol.getId())
                        .queryParam("moveToColumnId", outsiderColumns.getFirst().getId().toString())
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Target column not found in this project"));

        // Outsider cannot delete column
        mockMvc.perform(delete("/api/columns/{id}", todoCol.getId())
                        .cookie(outsiderCookie)
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Column not found"));

        // Move via query param -> 204
        mockMvc.perform(delete("/api/columns/{id}", todoCol.getId())
                        .queryParam("moveToColumnId", doneCol.getId().toString())
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent());
        assertThat(boardColumnRepository.findById(todoCol.getId())).isEmpty();
        assertThat(taskRepository.findById(movedViaQuery.getId()).orElseThrow().getColumn().getId())
                .isEqualTo(doneCol.getId());

        // Move via request body -> 204
        mockMvc.perform(delete("/api/columns/{id}", inProgressCol.getId())
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "moveToColumnId": "%s"
                                }
                                """.formatted(doneCol.getId())))
                .andExpect(status().isNoContent());
        assertThat(boardColumnRepository.findById(inProgressCol.getId())).isEmpty();
        assertThat(taskRepository.findById(movedViaBody.getId()).orElseThrow().getColumn().getId())
                .isEqualTo(doneCol.getId());

        // Cascade delete -> 204 and task removed
        mockMvc.perform(delete("/api/columns/{id}", qaColId)
                        .queryParam("cascade", "true")
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent());
        assertThat(boardColumnRepository.findById(qaColId)).isEmpty();
        assertThat(taskRepository.findById(cascadedTask.getId())).isEmpty();

        // 7. Cannot delete the last remaining column -> 400
        mockMvc.perform(delete("/api/columns/{id}", doneCol.getId())
                        .queryParam("cascade", "true")
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Project must keep at least one column"));
        assertThat(boardColumnRepository.findById(doneCol.getId())).isPresent();
    }

    private UUID createProject(Cookie cookie, String name) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/projects")
                        .cookie(cookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "%s"
                                }
                                """.formatted(name)))
                .andExpect(status().isCreated())
                .andReturn();
        return UUID.fromString(JsonPath.read(result.getResponse().getContentAsString(), "$.id"));
    }

    private Cookie registerAndLogin(String email, String password) throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "%s",
                                  "password": "%s"
                                }
                                """.formatted(email, password)))
                .andExpect(status().isCreated());

        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "%s",
                                  "password": "%s"
                                }
                                """.formatted(email, password)))
                .andExpect(status().isOk())
                .andReturn();

        String setCookie = loginResult.getResponse().getHeader(HttpHeaders.SET_COOKIE);
        assertThat(setCookie).isNotNull();
        String jwtToken = setCookie.split(";", 2)[0].substring("access_token=".length());
        return new Cookie("access_token", jwtToken);
    }
}
