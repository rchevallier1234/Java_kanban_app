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
