package com.kanban.kanban_api.service;

import com.kanban.kanban_api.exception.InvalidFilterException;
import com.kanban.kanban_api.exception.ProjectNotFoundException;
import com.kanban.kanban_api.exception.UserNotFoundException;
import com.kanban.kanban_api.mapper.ProjectMapper;
import com.kanban.kanban_api.mapper.TaskMapper;
import com.kanban.kanban_api.model.dto.CreateProjectRequest;
import com.kanban.kanban_api.model.dto.ProjectDetailsResponse;
import com.kanban.kanban_api.model.dto.ProjectSummaryResponse;
import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Project;
import com.kanban.kanban_api.model.entity.ProjectMember;
import com.kanban.kanban_api.model.entity.Task;
import com.kanban.kanban_api.model.entity.User;
import com.kanban.kanban_api.model.enums.ProjectRole;
import com.kanban.kanban_api.model.enums.TaskPriority;
import com.kanban.kanban_api.repository.BoardColumnRepository;
import com.kanban.kanban_api.repository.ProjectMemberRepository;
import com.kanban.kanban_api.repository.ProjectRepository;
import com.kanban.kanban_api.repository.TaskRepository;
import com.kanban.kanban_api.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ProjectServiceTest {

    @Mock
    private ProjectRepository projectRepository;

    @Mock
    private BoardColumnRepository boardColumnRepository;

    @Mock
    private TaskRepository taskRepository;

    @Mock
    private ProjectMemberRepository projectMemberRepository;

    @Mock
    private UserRepository userRepository;

    private ProjectService projectService;

    @BeforeEach
    void setUp() {
        projectService = new ProjectService(
                projectRepository,
                boardColumnRepository,
                taskRepository,
                projectMemberRepository,
                userRepository,
                new ProjectMapper(new TaskMapper())
        );
    }

    @Test
    @SuppressWarnings("unchecked")
    void createProjectShouldSaveProjectAndThreeDefaultColumns() {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        User owner = new User(userId, "owner@example.com", "hash");
        when(userRepository.findById(userId)).thenReturn(Optional.of(owner));
        when(projectRepository.save(any(Project.class))).thenAnswer(invocation -> {
            Project p = invocation.getArgument(0);
            return new Project(projectId, p.getName(), p.getDescription(), p.getOwner());
        });

        ProjectSummaryResponse result = projectService.createProject(
                userId,
                new CreateProjectRequest("  Roadmap 2026  ", "  Q1 planning  ")
        );

        assertThat(result.id()).isEqualTo(projectId);
        assertThat(result.name()).isEqualTo("Roadmap 2026");
        assertThat(result.description()).isEqualTo("Q1 planning");
        assertThat(result.ownerId()).isEqualTo(userId);
        assertThat(result.currentUserRole()).isEqualTo(ProjectRole.OWNER);

        ArgumentCaptor<List<BoardColumn>> columnsCaptor = ArgumentCaptor.forClass(List.class);
        verify(boardColumnRepository).saveAll(columnsCaptor.capture());
        List<BoardColumn> savedColumns = columnsCaptor.getValue();
        assertThat(savedColumns).extracting(BoardColumn::getName)
                .containsExactly("To Do", "In Progress", "Done");
        assertThat(savedColumns).extracting(BoardColumn::getOrderIndex)
                .containsExactly(0, 1, 2);
    }

    @Test
    void createProjectShouldThrowWhenOwnerNotFound() {
        UUID userId = UUID.randomUUID();
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> projectService.createProject(userId, new CreateProjectRequest("Board", null)))
                .isInstanceOf(UserNotFoundException.class);
    }

    @Test
    void getProjectsShouldResolveOwnerAndEditorRoles() {
        UUID userId = UUID.randomUUID();
        UUID otherOwnerId = UUID.randomUUID();
        UUID ownedProjectId = UUID.randomUUID();
        UUID sharedProjectId = UUID.randomUUID();

        User user = new User(userId, "user@example.com", "hash");
        User otherOwner = new User(otherOwnerId, "other@example.com", "hash");
        Project ownedProject = new Project(ownedProjectId, "Owned", null, user);
        Project sharedProject = new Project(sharedProjectId, "Shared", null, otherOwner);

        when(projectRepository.findAllAccessibleByUserId(userId)).thenReturn(List.of(ownedProject, sharedProject));
        when(projectMemberRepository.findByProjectIdsAndUserId(List.of(sharedProjectId), userId))
                .thenReturn(List.of(new ProjectMember(sharedProject, user, ProjectRole.EDITOR)));

        List<ProjectSummaryResponse> result = projectService.getProjects(userId);

        assertThat(result).hasSize(2);
        assertThat(result.get(0).currentUserRole()).isEqualTo(ProjectRole.OWNER);
        assertThat(result.get(1).currentUserRole()).isEqualTo(ProjectRole.EDITOR);
    }

    @Test
    void getProjectByIdShouldThrowProjectNotFoundWhenInaccessible() {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        when(projectRepository.findByIdAccessibleByUserId(projectId, userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> projectService.getProjectById(userId, projectId, null, null))
                .isInstanceOf(ProjectNotFoundException.class)
                .hasMessage("Project not found");
    }

    @Test
    void getProjectByIdShouldFilterByPriorityAndDueDate() {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        User owner = new User(userId, "owner@example.com", "hash");
        Project project = new Project(projectId, "Board", null, owner);
        BoardColumn column = new BoardColumn(UUID.randomUUID(), project, "To Do", 0);
        Task task = new Task(
                UUID.randomUUID(),
                column,
                project,
                "Urgent Task",
                null,
                TaskPriority.URGENT,
                Instant.parse("2026-12-25T10:00:00Z"),
                null
        );

        when(projectRepository.findByIdAccessibleByUserId(projectId, userId)).thenReturn(Optional.of(project));
        when(boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId)).thenReturn(List.of(column));
        when(taskRepository.findByProjectIdAndPriorityAndDueDateGreaterThanEqualAndDueDateLessThanOrderByCreatedAtAsc(
                projectId,
                TaskPriority.URGENT,
                Instant.parse("2026-12-25T00:00:00Z"),
                Instant.parse("2026-12-26T00:00:00Z")
        )).thenReturn(List.of(task));
        when(projectMemberRepository.findByProjectIdWithUserOrderByJoinedAtAsc(projectId)).thenReturn(List.of());

        ProjectDetailsResponse details = projectService.getProjectById(userId, projectId, "urgent", "2026-12-25");

        assertThat(details.columns().getFirst().tasks()).hasSize(1);
        assertThat(details.columns().getFirst().tasks().getFirst().title()).isEqualTo("Urgent Task");
    }

    @Test
    void getProjectByIdShouldRejectInvalidPriorityOrDueDateFilter() {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        User owner = new User(userId, "owner@example.com", "hash");
        Project project = new Project(projectId, "Board", null, owner);

        when(projectRepository.findByIdAccessibleByUserId(projectId, userId)).thenReturn(Optional.of(project));

        assertThatThrownBy(() -> projectService.getProjectById(userId, projectId, "INVALID", null))
                .isInstanceOf(InvalidFilterException.class)
                .hasMessageContaining("Priority filter must be one of");

        assertThatThrownBy(() -> projectService.getProjectById(userId, projectId, null, "not-a-date"))
                .isInstanceOf(InvalidFilterException.class)
                .hasMessage("Due date filter must be a valid date string");
    }
}
