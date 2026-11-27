package com.kanban.kanban_api;

import com.jayway.jsonpath.JsonPath;
import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Project;
import com.kanban.kanban_api.model.entity.ProjectMember;
import com.kanban.kanban_api.model.enums.ProjectRole;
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

import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
class TaskIntegrationTest {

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
    void fullTaskCreationAndDeletionLifecycleShouldWorkWithPermissionsAndValidation() throws Exception {
        Cookie ownerCookie = registerAndLogin("owner@example.com", "LongPassword1234!");
        Cookie editorCookie = registerAndLogin("editor@example.com", "LongPassword1234!");
        Cookie outsiderCookie = registerAndLogin("outsider@example.com", "LongPassword1234!");

        var owner = userRepository.findByEmail("owner@example.com").orElseThrow();
        var editor = userRepository.findByEmail("editor@example.com").orElseThrow();
        var outsider = userRepository.findByEmail("outsider@example.com").orElseThrow();

        UUID ownerProjectId = createProject(ownerCookie, "Owner Board");
        UUID outsiderProjectId = createProject(outsiderCookie, "Outsider Board");

        List<BoardColumn> ownerColumns = boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(ownerProjectId);
        List<BoardColumn> outsiderColumns = boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(outsiderProjectId);
        BoardColumn todoCol = ownerColumns.get(0);
        BoardColumn inProgressCol = ownerColumns.get(1);

        Project persistedProject = projectRepository.findById(ownerProjectId).orElseThrow();
        projectMemberRepository.save(new ProjectMember(persistedProject, editor, ProjectRole.EDITOR));

        // 1. Owner creates a task with defaults (first column, MEDIUM priority)
        MvcResult defaultTaskResult = mockMvc.perform(post("/api/projects/{projectId}/tasks", ownerProjectId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "  Default task  ",
                                  "description": "  Initial details  "
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("Default task"))
                .andExpect(jsonPath("$.description").value("Initial details"))
                .andExpect(jsonPath("$.project_id").value(ownerProjectId.toString()))
                .andExpect(jsonPath("$.column_id").value(todoCol.getId().toString()))
                .andExpect(jsonPath("$.priority").value("MEDIUM"))
                .andExpect(jsonPath("$.due_date").doesNotExist())
                .andExpect(jsonPath("$.assigned_to").doesNotExist())
                .andExpect(jsonPath("$.created_at").isNotEmpty())
                .andExpect(jsonPath("$.updated_at").isNotEmpty())
                .andReturn();

        UUID defaultTaskId = UUID.fromString(JsonPath.read(defaultTaskResult.getResponse().getContentAsString(), "$.id"));
        assertThat(taskRepository.findById(defaultTaskId)).isPresent();

        // 2. Editor creates a task with explicit column, priority, future due_date and assignee (snake_case & camelCase mix)
        Instant futureDate = Instant.now().plus(3, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        MvcResult editorTaskResult = mockMvc.perform(post("/api/projects/{projectId}/tasks", ownerProjectId)
                        .cookie(editorCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Collaborative task",
                                  "columnId": "%s",
                                  "priority": "HIGH",
                                  "due_date": "%s",
                                  "assigned_to": "%s"
                                }
                                """.formatted(inProgressCol.getId(), futureDate, owner.getId())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.column_id").value(inProgressCol.getId().toString()))
                .andExpect(jsonPath("$.priority").value("HIGH"))
                .andExpect(jsonPath("$.due_date").value(futureDate.toString()))
                .andExpect(jsonPath("$.assigned_to").value(owner.getId().toString()))
                .andReturn();

        UUID editorTaskId = UUID.fromString(JsonPath.read(editorTaskResult.getResponse().getContentAsString(), "$.id"));

        // Verify both tasks show up in GET /api/projects/{id}
        mockMvc.perform(get("/api/projects/{id}", ownerProjectId).cookie(ownerCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tasks").doesNotExist())
                .andExpect(jsonPath("$.columns[0].tasks", hasSize(1)))
                .andExpect(jsonPath("$.columns[1].tasks", hasSize(1)));

        // 3. Validation failures
        mockMvc.perform(post("/api/projects/{projectId}/tasks", ownerProjectId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Bad priority",
                                  "priority": "CRITICAL"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Priority must be one of: LOW, MEDIUM, HIGH, URGENT"));

        String pastDate = Instant.now().minus(1, ChronoUnit.DAYS).toString();
        mockMvc.perform(post("/api/projects/{projectId}/tasks", ownerProjectId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Past due date",
                                  "dueDate": "%s"
                                }
                                """.formatted(pastDate)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Due date cannot be in the past"));

        mockMvc.perform(post("/api/projects/{projectId}/tasks", ownerProjectId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Unknown assignee",
                                  "assignedTo": "%s"
                                }
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Assigned user not found"));

        mockMvc.perform(post("/api/projects/{projectId}/tasks", ownerProjectId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Outsider assignee",
                                  "assignedTo": "%s"
                                }
                                """.formatted(outsider.getId())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Assigned user is not a member of this project"));

        mockMvc.perform(post("/api/projects/{projectId}/tasks", ownerProjectId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Foreign column",
                                  "columnId": "%s"
                                }
                                """.formatted(outsiderColumns.getFirst().getId())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Specified column does not belong to this project"));

        // 4. Outsider cannot create or delete tasks in owner's project
        mockMvc.perform(post("/api/projects/{projectId}/tasks", ownerProjectId)
                        .cookie(outsiderCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Sneaky task"
                                }
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Project not found"));

        mockMvc.perform(delete("/api/tasks/{id}", defaultTaskId)
                        .cookie(outsiderCookie)
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Task not found"));
        assertThat(taskRepository.findById(defaultTaskId)).isPresent();

        // 5. Editor deletes owner's task -> 204 No Content
        mockMvc.perform(delete("/api/tasks/{id}", defaultTaskId)
                        .cookie(editorCookie)
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent());
        assertThat(taskRepository.findById(defaultTaskId)).isEmpty();

        // Deleting already-deleted task -> 404 Not Found
        mockMvc.perform(delete("/api/tasks/{id}", defaultTaskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Task not found"));

        // 6. Owner deletes editor's task -> 204 No Content
        mockMvc.perform(delete("/api/tasks/{id}", editorTaskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isNoContent());
        assertThat(taskRepository.findById(editorTaskId)).isEmpty();

        mockMvc.perform(get("/api/projects/{id}", ownerProjectId).cookie(ownerCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tasks").doesNotExist())
                .andExpect(jsonPath("$.columns[0].tasks", hasSize(0)))
                .andExpect(jsonPath("$.columns[1].tasks", hasSize(0)));
    }

    @Test
    void updateTaskAndStatusLifecycleShouldWorkWithPermissionsPartialPatchesAndValidation() throws Exception {
        Cookie ownerCookie = registerAndLogin("owner-update@example.com", "LongPassword1234!");
        Cookie editorCookie = registerAndLogin("editor-update@example.com", "LongPassword1234!");
        Cookie outsiderCookie = registerAndLogin("outsider-update@example.com", "LongPassword1234!");

        var owner = userRepository.findByEmail("owner-update@example.com").orElseThrow();
        var editor = userRepository.findByEmail("editor-update@example.com").orElseThrow();
        var outsider = userRepository.findByEmail("outsider-update@example.com").orElseThrow();

        UUID ownerProjectId = createProject(ownerCookie, "Update Board");
        UUID outsiderProjectId = createProject(outsiderCookie, "Foreign Board");

        List<BoardColumn> ownerColumns = boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(ownerProjectId);
        List<BoardColumn> outsiderColumns = boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(outsiderProjectId);
        BoardColumn todoCol = ownerColumns.get(0);
        BoardColumn inProgressCol = ownerColumns.get(1);
        BoardColumn doneCol = ownerColumns.get(2);

        Project persistedProject = projectRepository.findById(ownerProjectId).orElseThrow();
        projectMemberRepository.save(new ProjectMember(persistedProject, editor, ProjectRole.EDITOR));

        MvcResult createdResult = mockMvc.perform(post("/api/projects/{projectId}/tasks", ownerProjectId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Initial task",
                                  "description": "Initial description"
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        UUID taskId = UUID.fromString(JsonPath.read(createdResult.getResponse().getContentAsString(), "$.id"));

        // 1. Owner updates title and description
        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "  Edited title  ",
                                  "description": "  Edited description  "
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(taskId.toString()))
                .andExpect(jsonPath("$.title").value("Edited title"))
                .andExpect(jsonPath("$.description").value("Edited description"))
                .andExpect(jsonPath("$.priority").value("MEDIUM"))
                .andExpect(jsonPath("$.column_id").value(todoCol.getId().toString()));

        // 2. Editor updates priority, due_date, and assigned_to via snake_case without changing title/description
        Instant futureDate = Instant.now().plus(4, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(editorCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "priority": "URGENT",
                                  "due_date": "%s",
                                  "assigned_to": "%s"
                                }
                                """.formatted(futureDate, editor.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Edited title"))
                .andExpect(jsonPath("$.description").value("Edited description"))
                .andExpect(jsonPath("$.priority").value("URGENT"))
                .andExpect(jsonPath("$.due_date").value(futureDate.toString()))
                .andExpect(jsonPath("$.assigned_to").value(editor.getId().toString()));

        // 3. Partial update preserves an existing overdue due_date in DB
        Instant overdueDate = Instant.now().minus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        var overdueTask = taskRepository.findById(taskId).orElseThrow();
        overdueTask.setDueDate(overdueDate);
        taskRepository.saveAndFlush(overdueTask);

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Updated while overdue"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Updated while overdue"))
                .andExpect(jsonPath("$.due_date").value(overdueDate.toString()))
                .andExpect(jsonPath("$.assigned_to").value(editor.getId().toString()));

        // 4. Explicit null clears description, dueDate, and assignedTo
        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "description": null,
                                  "dueDate": null,
                                  "assignedTo": null
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Updated while overdue"))
                .andExpect(jsonPath("$.description").doesNotExist())
                .andExpect(jsonPath("$.due_date").doesNotExist())
                .andExpect(jsonPath("$.assigned_to").doesNotExist());

        var clearedInDb = taskRepository.findById(taskId).orElseThrow();
        assertThat(clearedInDb.getDescription()).isNull();
        assertThat(clearedInDb.getDueDate()).isNull();
        assertThat(clearedInDb.getAssignedTo()).isNull();

        // 5. PATCH /api/tasks/{id} validation & permission checks
        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Only title, description, priority, due_date, and assigned_to can be updated"));

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Valid",
                                  "columnId": "%s"
                                }
                                """.formatted(inProgressCol.getId())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Only title, description, priority, due_date, and assigned_to can be updated"));

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(ownerCookie)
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
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "assignedTo": "%s"
                                }
                                """.formatted(outsider.getId())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Assigned user is not a member of this project"));

        mockMvc.perform(patch("/api/tasks/{id}", taskId)
                        .cookie(outsiderCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Outsider edit"
                                }
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Task not found"));

        // 6. Editor moves task to In Progress, then owner moves it to Done (using column_id alias)
        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(editorCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(inProgressCol.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(taskId.toString()))
                .andExpect(jsonPath("$.column_id").value(inProgressCol.getId().toString()));

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "column_id": "%s"
                                }
                                """.formatted(doneCol.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.column_id").value(doneCol.getId().toString()));

        mockMvc.perform(get("/api/projects/{id}", ownerProjectId).cookie(ownerCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.columns[0].tasks", hasSize(0)))
                .andExpect(jsonPath("$.columns[1].tasks", hasSize(0)))
                .andExpect(jsonPath("$.columns[2].tasks", hasSize(1)))
                .andExpect(jsonPath("$.columns[2].tasks[0].id").value(taskId.toString()));

        // 7. PATCH /api/tasks/{id}/status validation & permission checks
        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Column ID is required"));

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "not-a-uuid"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Column ID must be a valid UUID"));

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Target column not found"));

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(outsiderColumns.getFirst().getId())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Target column does not belong to the same project"));

        mockMvc.perform(patch("/api/tasks/{id}/status", taskId)
                        .cookie(outsiderCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "columnId": "%s"
                                }
                                """.formatted(todoCol.getId())))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Task not found"));

        assertThat(taskRepository.findById(taskId).orElseThrow().getColumn().getId()).isEqualTo(doneCol.getId());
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
