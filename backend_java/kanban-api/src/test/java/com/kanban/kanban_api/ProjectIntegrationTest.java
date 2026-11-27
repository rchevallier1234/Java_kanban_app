package com.kanban.kanban_api;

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

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ProjectIntegrationTest {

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
    void fullProjectLifecycleShouldWorkWithDefaultColumnsFilteringAndSharing() throws Exception {
        Cookie ownerCookie = registerAndLogin("owner@example.com", "LongPassword1234!");
        Cookie editorCookie = registerAndLogin("editor@example.com", "LongPassword1234!");
        Cookie outsiderCookie = registerAndLogin("outsider@example.com", "LongPassword1234!");

        var owner = userRepository.findByEmail("owner@example.com").orElseThrow();
        var editor = userRepository.findByEmail("editor@example.com").orElseThrow();

        MvcResult createResult = mockMvc.perform(post("/api/projects")
                        .cookie(ownerCookie)
                        .header("Sec-Fetch-Site", "same-origin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Roadmap 2026",
                                  "description": "Q1 planning"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Roadmap 2026"))
                .andExpect(jsonPath("$.description").value("Q1 planning"))
                .andExpect(jsonPath("$.owner_id").value(owner.getId().toString()))
                .andExpect(jsonPath("$.current_user_role").value("OWNER"))
                .andReturn();

        String body = createResult.getResponse().getContentAsString();
        String projectIdStr = com.jayway.jsonpath.JsonPath.read(body, "$.id");
        UUID projectId = UUID.fromString(projectIdStr);

        var columns = boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId);
        assertThat(columns).extracting(BoardColumn::getName)
                .containsExactly("To Do", "In Progress", "Done");

        Project persistedProject = projectRepository.findById(projectId).orElseThrow();
        projectMemberRepository.save(new ProjectMember(persistedProject, editor, ProjectRole.EDITOR));

        BoardColumn todoCol = columns.getFirst();
        taskRepository.save(new Task(
                todoCol, persistedProject, "Low task", null,
                TaskPriority.LOW, Instant.parse("2026-12-24T10:00:00Z"), null
        ));
        taskRepository.save(new Task(
                todoCol, persistedProject, "Urgent task", "Important",
                TaskPriority.URGENT, Instant.parse("2026-12-25T10:00:00Z"), editor
        ));

        mockMvc.perform(get("/api/projects").cookie(ownerCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].current_user_role").value("OWNER"));

        mockMvc.perform(get("/api/projects").cookie(editorCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].current_user_role").value("EDITOR"));

        mockMvc.perform(get("/api/projects").cookie(outsiderCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/api/projects/{id}", projectId)
                        .queryParam("priority", "URGENT")
                        .queryParam("due_date", "2026-12-25")
                        .cookie(editorCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.current_user_role").value("EDITOR"))
                .andExpect(jsonPath("$.columns", hasSize(3)))
                .andExpect(jsonPath("$.columns[0].tasks", hasSize(1)))
                .andExpect(jsonPath("$.columns[0].tasks[0].title").value("Urgent task"))
                .andExpect(jsonPath("$.tasks").doesNotExist())
                .andExpect(jsonPath("$.members", hasSize(2)))
                .andExpect(jsonPath("$.members[*].role", containsInAnyOrder("OWNER", "EDITOR")));

        mockMvc.perform(get("/api/projects/{id}", projectId).cookie(outsiderCookie))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Project not found"));

        mockMvc.perform(get("/api/profile/export").cookie(ownerCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.projects", hasSize(1)))
                .andExpect(jsonPath("$.projects[0].id").value(projectId.toString()));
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
