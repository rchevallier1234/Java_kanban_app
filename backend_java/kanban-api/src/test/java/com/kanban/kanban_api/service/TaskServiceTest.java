package com.kanban.kanban_api.service;

import com.kanban.kanban_api.exception.InvalidTaskException;
import com.kanban.kanban_api.exception.ProjectNotFoundException;
import com.kanban.kanban_api.exception.TaskNotFoundException;
import com.kanban.kanban_api.mapper.TaskMapper;
import com.kanban.kanban_api.model.dto.CreateTaskRequest;
import com.kanban.kanban_api.model.dto.TaskResponse;
import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Project;
import com.kanban.kanban_api.model.entity.Task;
import com.kanban.kanban_api.model.enums.TaskPriority;
import com.kanban.kanban_api.model.entity.User;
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
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TaskServiceTest {

    @Mock
    private TaskRepository taskRepository;

    @Mock
    private ProjectRepository projectRepository;

    @Mock
    private BoardColumnRepository boardColumnRepository;

    @Mock
    private ProjectMemberRepository projectMemberRepository;

    @Mock
    private UserRepository userRepository;

    private TaskService taskService;

    private UUID ownerId;
    private UUID editorId;
    private UUID projectId;
    private UUID todoColumnId;
    private UUID inProgressColumnId;
    private User owner;
    private User editor;
    private Project project;
    private BoardColumn todoColumn;
    private BoardColumn inProgressColumn;

    @BeforeEach
    void setUp() {
        taskService = new TaskService(
                taskRepository,
                projectRepository,
                boardColumnRepository,
                projectMemberRepository,
                userRepository,
                new TaskMapper()
        );

        ownerId = UUID.randomUUID();
        editorId = UUID.randomUUID();
        projectId = UUID.randomUUID();
        todoColumnId = UUID.randomUUID();
        inProgressColumnId = UUID.randomUUID();

        owner = new User(ownerId, "owner@example.com", "hash");
        editor = new User(editorId, "editor@example.com", "hash");
        project = new Project(projectId, "Roadmap", "Q1 plan", owner);
        todoColumn = new BoardColumn(todoColumnId, project, "To Do", 0);
        inProgressColumn = new BoardColumn(inProgressColumnId, project, "In Progress", 1);
    }

    @Test
    void createTaskShouldDefaultToFirstColumnAndMediumPriority() {
        UUID savedTaskId = UUID.randomUUID();
        when(projectRepository.findByIdAccessibleByUserId(projectId, ownerId)).thenReturn(Optional.of(project));
        when(boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId))
                .thenReturn(List.of(todoColumn, inProgressColumn));
        when(taskRepository.saveAndFlush(any(Task.class))).thenAnswer(invocation -> {
            Task t = invocation.getArgument(0);
            return new Task(savedTaskId, t.getColumn(), t.getProject(), t.getTitle(),
                    t.getDescription(), t.getPriority(), t.getDueDate(), t.getAssignedTo());
        });

        TaskResponse result = taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("  New task  ", "  Details  ", null, null, null, null)
        );

        assertThat(result.id()).isEqualTo(savedTaskId);
        assertThat(result.projectId()).isEqualTo(projectId);
        assertThat(result.columnId()).isEqualTo(todoColumnId);
        assertThat(result.title()).isEqualTo("New task");
        assertThat(result.description()).isEqualTo("Details");
        assertThat(result.priority()).isEqualTo(TaskPriority.MEDIUM);
        assertThat(result.dueDate()).isNull();
        assertThat(result.assignedTo()).isNull();
    }

    @Test
    void createTaskShouldAllowEditorAndSetExplicitColumnPriorityDueDateAndMemberAssignee() {
        UUID savedTaskId = UUID.randomUUID();
        Instant futureDueDate = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);

        when(projectRepository.findByIdAccessibleByUserId(projectId, editorId)).thenReturn(Optional.of(project));
        when(userRepository.findById(editorId)).thenReturn(Optional.of(editor));
        when(projectMemberRepository.existsByProjectIdAndUserId(projectId, editorId)).thenReturn(true);
        when(boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId))
                .thenReturn(List.of(todoColumn, inProgressColumn));
        when(taskRepository.saveAndFlush(any(Task.class))).thenAnswer(invocation -> {
            Task t = invocation.getArgument(0);
            return new Task(savedTaskId, t.getColumn(), t.getProject(), t.getTitle(),
                    t.getDescription(), t.getPriority(), t.getDueDate(), t.getAssignedTo());
        });

        TaskResponse result = taskService.createTask(
                editorId,
                projectId,
                new CreateTaskRequest(
                        "Editor task",
                        null,
                        inProgressColumnId.toString(),
                        "high",
                        futureDueDate.toString(),
                        editorId.toString()
                )
        );

        assertThat(result.id()).isEqualTo(savedTaskId);
        assertThat(result.columnId()).isEqualTo(inProgressColumnId);
        assertThat(result.priority()).isEqualTo(TaskPriority.HIGH);
        assertThat(result.dueDate()).isEqualTo(futureDueDate);
        assertThat(result.assignedTo()).isEqualTo(editorId);

        ArgumentCaptor<Task> captor = ArgumentCaptor.forClass(Task.class);
        verify(taskRepository).saveAndFlush(captor.capture());
        assertThat(captor.getValue().getPriority()).isEqualTo(TaskPriority.HIGH);
        assertThat(captor.getValue().getAssignedTo()).isSameAs(editor);
    }

    @Test
    void createTaskShouldAllowAssigningProjectOwnerWithoutMembershipQuery() {
        UUID savedTaskId = UUID.randomUUID();
        when(projectRepository.findByIdAccessibleByUserId(projectId, ownerId)).thenReturn(Optional.of(project));
        when(userRepository.findById(ownerId)).thenReturn(Optional.of(owner));
        when(boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId))
                .thenReturn(List.of(todoColumn));
        when(taskRepository.saveAndFlush(any(Task.class))).thenAnswer(invocation -> {
            Task t = invocation.getArgument(0);
            return new Task(savedTaskId, t.getColumn(), t.getProject(), t.getTitle(),
                    t.getDescription(), t.getPriority(), t.getDueDate(), t.getAssignedTo());
        });

        TaskResponse result = taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Owner assigned", null, "", "URGENT", "", ownerId.toString())
        );

        assertThat(result.assignedTo()).isEqualTo(ownerId);
        assertThat(result.priority()).isEqualTo(TaskPriority.URGENT);
        verify(projectMemberRepository, never()).existsByProjectIdAndUserId(any(), any());
    }

    @Test
    void createTaskShouldAcceptOffsetDateTimeAndIsoLocalDateDueDates() {
        UUID savedTaskId = UUID.randomUUID();
        when(projectRepository.findByIdAccessibleByUserId(projectId, ownerId)).thenReturn(Optional.of(project));
        when(boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId))
                .thenReturn(List.of(todoColumn));
        when(taskRepository.saveAndFlush(any(Task.class))).thenAnswer(invocation -> {
            Task t = invocation.getArgument(0);
            return new Task(savedTaskId, t.getColumn(), t.getProject(), t.getTitle(),
                    t.getDescription(), t.getPriority(), t.getDueDate(), t.getAssignedTo());
        });

        TaskResponse offsetResult = taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Offset date", null, null, null, "2099-05-10T12:00:00+02:00", null)
        );
        assertThat(offsetResult.dueDate()).isEqualTo(Instant.parse("2099-05-10T10:00:00Z"));

        TaskResponse localDateResult = taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Local date", null, null, null, "2099-05-10", null)
        );
        assertThat(localDateResult.dueDate()).isEqualTo(Instant.parse("2099-05-10T00:00:00Z"));
    }

    @Test
    void createTaskShouldThrowProjectNotFoundWhenInaccessible() {
        UUID outsiderId = UUID.randomUUID();
        when(projectRepository.findByIdAccessibleByUserId(projectId, outsiderId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> taskService.createTask(
                outsiderId,
                projectId,
                new CreateTaskRequest("Task", null, null, null, null, null)
        ))
                .isInstanceOf(ProjectNotFoundException.class)
                .hasMessage("Project not found");

        verify(taskRepository, never()).saveAndFlush(any());
    }

    @Test
    void createTaskShouldRejectInvalidPriority() {
        when(projectRepository.findByIdAccessibleByUserId(projectId, ownerId)).thenReturn(Optional.of(project));

        assertThatThrownBy(() -> taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Task", null, null, "CRITICAL", null, null)
        ))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Priority must be one of: LOW, MEDIUM, HIGH, URGENT");
    }

    @Test
    void createTaskShouldRejectInvalidOrPastDueDate() {
        when(projectRepository.findByIdAccessibleByUserId(projectId, ownerId)).thenReturn(Optional.of(project));

        assertThatThrownBy(() -> taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Task", null, null, null, "invalid-date", null)
        ))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Due date must be a valid ISO date string");

        assertThatThrownBy(() -> taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Task", null, null, null, "   ", null)
        ))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Due date must be a valid ISO date string");

        String pastDate = Instant.now().minus(1, ChronoUnit.DAYS).toString();
        assertThatThrownBy(() -> taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Task", null, null, null, pastDate, null)
        ))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Due date cannot be in the past");
    }

    @Test
    void createTaskShouldRejectInvalidUnknownOrNonMemberAssignee() {
        when(projectRepository.findByIdAccessibleByUserId(projectId, ownerId)).thenReturn(Optional.of(project));

        assertThatThrownBy(() -> taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Task", null, null, null, null, "not-a-uuid")
        ))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Assigned user ID must be a valid UUID");

        UUID missingUserId = UUID.randomUUID();
        when(userRepository.findById(missingUserId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Task", null, null, null, null, missingUserId.toString())
        ))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Assigned user not found");

        UUID outsiderId = UUID.randomUUID();
        User outsider = new User(outsiderId, "outsider@example.com", "hash");
        when(userRepository.findById(outsiderId)).thenReturn(Optional.of(outsider));
        when(projectMemberRepository.existsByProjectIdAndUserId(projectId, outsiderId)).thenReturn(false);

        assertThatThrownBy(() -> taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Task", null, null, null, null, outsiderId.toString())
        ))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Assigned user is not a member of this project");
    }

    @Test
    void createTaskShouldRejectMissingColumnsInvalidColumnIdOrForeignColumn() {
        when(projectRepository.findByIdAccessibleByUserId(projectId, ownerId)).thenReturn(Optional.of(project));

        assertThatThrownBy(() -> taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Task", null, "not-a-uuid", null, null, null)
        ))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Column ID must be a valid UUID");

        when(boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId)).thenReturn(List.of());

        assertThatThrownBy(() -> taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Task", null, null, null, null, null)
        ))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Project has no columns to attach task to");

        when(boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId)).thenReturn(List.of(todoColumn));
        UUID foreignColumnId = UUID.randomUUID();

        assertThatThrownBy(() -> taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Task", null, foreignColumnId.toString(), null, null, null)
        ))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Specified column does not belong to this project");
    }

    @Test
    void deleteTaskShouldDeleteAndFlushWhenAccessible() {
        UUID taskId = UUID.randomUUID();
        Task task = new Task(taskId, todoColumn, project, "Task to delete", null, TaskPriority.MEDIUM, null, null);
        when(taskRepository.findByIdAccessibleByUserId(taskId, editorId)).thenReturn(Optional.of(task));

        taskService.deleteTask(editorId, taskId);

        verify(taskRepository).delete(task);
        verify(taskRepository).flush();
    }

    @Test
    void deleteTaskShouldThrowTaskNotFoundWhenMissingOrInaccessible() {
        UUID taskId = UUID.randomUUID();
        UUID outsiderId = UUID.randomUUID();
        when(taskRepository.findByIdAccessibleByUserId(taskId, outsiderId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> taskService.deleteTask(outsiderId, taskId))
                .isInstanceOf(TaskNotFoundException.class)
                .hasMessage("Task not found");

        verify(taskRepository, never()).delete(any());
        verify(taskRepository, never()).flush();
    }
}
