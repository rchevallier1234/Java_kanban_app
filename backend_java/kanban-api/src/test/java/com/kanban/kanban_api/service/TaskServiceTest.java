package com.kanban.kanban_api.service;

import com.kanban.kanban_api.event.EventPublisher;
import com.kanban.kanban_api.exception.ColumnNotFoundException;
import com.kanban.kanban_api.exception.InvalidTaskException;
import com.kanban.kanban_api.exception.ProjectNotFoundException;
import com.kanban.kanban_api.exception.TaskNotFoundException;
import com.kanban.kanban_api.mapper.TaskMapper;
import com.kanban.kanban_api.model.dto.CreateTaskRequest;
import com.kanban.kanban_api.model.dto.TaskResponse;
import com.kanban.kanban_api.model.dto.UpdateTaskRequest;
import com.kanban.kanban_api.model.dto.UpdateTaskStatusRequest;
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
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.openapitools.jackson.nullable.JsonNullable;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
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

    @Mock
    private EventPublisher eventPublisher;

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
                new TaskMapper(),
                eventPublisher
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
        verify(eventPublisher).publishTaskCreated(result, ownerId);
        verify(eventPublisher, never()).publishTaskAssigned(any(), any(), any());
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
    void updateTaskShouldApplyPartialUpdatesAndPreserveOmittedFieldsIncludingOverdueDueDate() {
        UUID taskId = UUID.randomUUID();
        Instant overdueDate = Instant.now().minus(3, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        Task task = new Task(taskId, todoColumn, project, "Original title", "Original desc", TaskPriority.HIGH, overdueDate, owner);
        when(taskRepository.findByIdAccessibleByUserId(taskId, editorId)).thenReturn(Optional.of(task));
        when(taskRepository.saveAndFlush(task)).thenReturn(task);

        UpdateTaskRequest request = new UpdateTaskRequest(
                JsonNullable.undefined(),
                JsonNullable.of("  Updated description only  "),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined()
        );

        TaskResponse result = taskService.updateTask(editorId, taskId, request);

        assertThat(result.title()).isEqualTo("Original title");
        assertThat(result.description()).isEqualTo("Updated description only");
        assertThat(result.priority()).isEqualTo(TaskPriority.HIGH);
        assertThat(result.dueDate()).isEqualTo(overdueDate);
        assertThat(result.assignedTo()).isEqualTo(ownerId);
        verify(taskRepository).saveAndFlush(task);
        verify(eventPublisher, never()).publishTaskAssigned(any(), any(), any());
    }

    @Test
    void updateTaskShouldUpdateAllAllowedFieldsAndAllowClearingNullableFields() {
        UUID taskId = UUID.randomUUID();
        Instant futureDueDate = Instant.now().plus(5, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        Task task = new Task(taskId, todoColumn, project, "Old title", "Old desc", TaskPriority.LOW, null, null);
        when(taskRepository.findByIdAccessibleByUserId(taskId, ownerId)).thenReturn(Optional.of(task));
        when(userRepository.findById(editorId)).thenReturn(Optional.of(editor));
        when(projectMemberRepository.existsByProjectIdAndUserId(projectId, editorId)).thenReturn(true);
        when(taskRepository.saveAndFlush(task)).thenReturn(task);

        UpdateTaskRequest fullUpdate = new UpdateTaskRequest(
                JsonNullable.of("  New title  "),
                JsonNullable.of("  New desc  "),
                JsonNullable.of(TaskPriority.fromValue("urgent")),
                JsonNullable.of(futureDueDate),
                JsonNullable.of(editorId)
        );

        TaskResponse updated = taskService.updateTask(ownerId, taskId, fullUpdate);
        assertThat(updated.title()).isEqualTo("New title");
        assertThat(updated.description()).isEqualTo("New desc");
        assertThat(updated.priority()).isEqualTo(TaskPriority.URGENT);
        assertThat(updated.dueDate()).isEqualTo(futureDueDate);
        assertThat(updated.assignedTo()).isEqualTo(editorId);

        UpdateTaskRequest clearFields = new UpdateTaskRequest(
                JsonNullable.undefined(),
                JsonNullable.of(null),
                JsonNullable.of(null),
                JsonNullable.of(null),
                JsonNullable.of(null)
        );

        TaskResponse cleared = taskService.updateTask(ownerId, taskId, clearFields);
        assertThat(cleared.title()).isEqualTo("New title");
        assertThat(cleared.description()).isNull();
        assertThat(cleared.priority()).isEqualTo(TaskPriority.MEDIUM);
        assertThat(cleared.dueDate()).isNull();
        assertThat(cleared.assignedTo()).isNull();
    }

    @Test
    void updateTaskShouldRejectEmptyPayloadAndInvalidTitleOrDescription() {
        UUID taskId = UUID.randomUUID();

        UpdateTaskRequest emptyRequest = new UpdateTaskRequest(null, null, null, null, null);
        assertThatThrownBy(() -> taskService.updateTask(ownerId, taskId, emptyRequest))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Only title, description, priority, due_date, and assigned_to can be updated");

        UpdateTaskRequest nullTitleRequest = new UpdateTaskRequest(
                JsonNullable.of(null),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined()
        );
        assertThatThrownBy(() -> taskService.updateTask(ownerId, taskId, nullTitleRequest))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Task title is required and must be non-empty");

        UpdateTaskRequest blankTitleRequest = new UpdateTaskRequest(
                JsonNullable.of("   "),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined()
        );
        assertThatThrownBy(() -> taskService.updateTask(ownerId, taskId, blankTitleRequest))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Task title is required and must be non-empty");

        UpdateTaskRequest longTitleRequest = new UpdateTaskRequest(
                JsonNullable.of("a".repeat(256)),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined()
        );
        assertThatThrownBy(() -> taskService.updateTask(ownerId, taskId, longTitleRequest))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Task title must not exceed 255 characters");

        UpdateTaskRequest longDescRequest = new UpdateTaskRequest(
                JsonNullable.undefined(),
                JsonNullable.of("a".repeat(2001)),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined()
        );
        assertThatThrownBy(() -> taskService.updateTask(ownerId, taskId, longDescRequest))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Task description must not exceed 2000 characters");

        verify(taskRepository, never()).findByIdAccessibleByUserId(any(), any());
        verify(taskRepository, never()).saveAndFlush(any());
    }

    @Test
    void updateTaskShouldThrowTaskNotFoundWhenMissingOrInaccessible() {
        UUID taskId = UUID.randomUUID();
        UUID outsiderId = UUID.randomUUID();
        when(taskRepository.findByIdAccessibleByUserId(taskId, outsiderId)).thenReturn(Optional.empty());

        UpdateTaskRequest request = new UpdateTaskRequest(
                JsonNullable.of("Sneaky update"),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined()
        );

        assertThatThrownBy(() -> taskService.updateTask(outsiderId, taskId, request))
                .isInstanceOf(TaskNotFoundException.class)
                .hasMessage("Task not found");

        verify(taskRepository, never()).saveAndFlush(any());
    }

    @Test
    void updateTaskShouldRejectInvalidPriorityPastDueDateAndInvalidAssignee() {
        UUID taskId = UUID.randomUUID();
        Task task = new Task(taskId, todoColumn, project, "Title", null, TaskPriority.MEDIUM, null, null);
        when(taskRepository.findByIdAccessibleByUserId(taskId, ownerId)).thenReturn(Optional.of(task));

        assertThatThrownBy(() -> TaskPriority.fromValue("CRITICAL"))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Priority must be one of: LOW, MEDIUM, HIGH, URGENT");

        UpdateTaskRequest pastDue = new UpdateTaskRequest(
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.of(Instant.now().minus(1, ChronoUnit.DAYS)),
                JsonNullable.undefined()
        );
        assertThatThrownBy(() -> taskService.updateTask(ownerId, taskId, pastDue))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Due date cannot be in the past");

        UUID outsiderId = UUID.randomUUID();
        User outsider = new User(outsiderId, "outsider@example.com", "hash");
        when(userRepository.findById(outsiderId)).thenReturn(Optional.of(outsider));
        when(projectMemberRepository.existsByProjectIdAndUserId(projectId, outsiderId)).thenReturn(false);

        UpdateTaskRequest nonMemberAssignee = new UpdateTaskRequest(
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.of(outsiderId)
        );
        assertThatThrownBy(() -> taskService.updateTask(ownerId, taskId, nonMemberAssignee))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Assigned user is not a member of this project");

        verify(taskRepository, never()).saveAndFlush(any());
    }

    @Test
    void updateTaskStatusShouldMoveTaskToTargetColumnInSameProject() {
        UUID taskId = UUID.randomUUID();
        Task task = new Task(taskId, todoColumn, project, "Move me", null, TaskPriority.MEDIUM, null, null);
        when(taskRepository.findByIdAccessibleByUserId(taskId, editorId)).thenReturn(Optional.of(task));
        when(boardColumnRepository.findById(inProgressColumnId)).thenReturn(Optional.of(inProgressColumn));
        when(taskRepository.saveAndFlush(task)).thenReturn(task);

        TaskResponse result = taskService.updateTaskStatus(
                editorId,
                taskId,
                new UpdateTaskStatusRequest(inProgressColumnId.toString())
        );

        assertThat(result.id()).isEqualTo(taskId);
        assertThat(result.columnId()).isEqualTo(inProgressColumnId);
        assertThat(task.getColumn()).isSameAs(inProgressColumn);
        verify(taskRepository).saveAndFlush(task);
        verify(eventPublisher).publishTaskMoved(result, editorId);
    }

    @Test
    void updateTaskStatusShouldValidateColumnIdAndHandleNotFoundAndCrossProjectColumn() {
        UUID taskId = UUID.randomUUID();
        UUID outsiderId = UUID.randomUUID();
        Task task = new Task(taskId, todoColumn, project, "Move me", null, TaskPriority.MEDIUM, null, null);

        assertThatThrownBy(() -> taskService.updateTaskStatus(ownerId, taskId, new UpdateTaskStatusRequest("   ")))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Column ID is required");

        assertThatThrownBy(() -> taskService.updateTaskStatus(ownerId, taskId, new UpdateTaskStatusRequest("not-a-uuid")))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Column ID must be a valid UUID");

        when(taskRepository.findByIdAccessibleByUserId(taskId, outsiderId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> taskService.updateTaskStatus(
                outsiderId, taskId, new UpdateTaskStatusRequest(inProgressColumnId.toString())
        ))
                .isInstanceOf(TaskNotFoundException.class)
                .hasMessage("Task not found");

        UUID missingColumnId = UUID.randomUUID();
        when(taskRepository.findByIdAccessibleByUserId(taskId, ownerId)).thenReturn(Optional.of(task));
        when(boardColumnRepository.findById(missingColumnId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> taskService.updateTaskStatus(
                ownerId, taskId, new UpdateTaskStatusRequest(missingColumnId.toString())
        ))
                .isInstanceOf(ColumnNotFoundException.class)
                .hasMessage("Target column not found");

        Project otherProject = new Project(UUID.randomUUID(), "Other", null, owner);
        UUID foreignColumnId = UUID.randomUUID();
        BoardColumn foreignColumn = new BoardColumn(foreignColumnId, otherProject, "Foreign", 0);
        when(boardColumnRepository.findById(foreignColumnId)).thenReturn(Optional.of(foreignColumn));
        assertThatThrownBy(() -> taskService.updateTaskStatus(
                ownerId, taskId, new UpdateTaskStatusRequest(foreignColumnId.toString())
        ))
                .isInstanceOf(InvalidTaskException.class)
                .hasMessage("Target column does not belong to the same project");

        verify(taskRepository, never()).saveAndFlush(any());
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void deleteTaskShouldDeleteAndFlushWhenAccessible() {
        UUID taskId = UUID.randomUUID();
        Task task = new Task(taskId, todoColumn, project, "Task to delete", null, TaskPriority.MEDIUM, null, null);
        when(taskRepository.findByIdAccessibleByUserId(taskId, editorId)).thenReturn(Optional.of(task));

        taskService.deleteTask(editorId, taskId);

        verify(taskRepository).delete(task);
        verify(taskRepository).flush();
        verify(eventPublisher).publishTaskDeleted(projectId, taskId, editorId);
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
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void createTaskWithAssigneeShouldPublishTaskCreatedAndTaskAssignedEventsInOrder() {
        UUID savedTaskId = UUID.randomUUID();

        when(projectRepository.findByIdAccessibleByUserId(projectId, ownerId)).thenReturn(Optional.of(project));
        when(userRepository.findById(editorId)).thenReturn(Optional.of(editor));
        when(projectMemberRepository.existsByProjectIdAndUserId(projectId, editorId)).thenReturn(true);
        when(boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId)).thenReturn(List.of(todoColumn));
        when(taskRepository.saveAndFlush(any(Task.class))).thenAnswer(invocation -> {
            Task t = invocation.getArgument(0);
            return new Task(savedTaskId, t.getColumn(), t.getProject(), t.getTitle(),
                    t.getDescription(), t.getPriority(), t.getDueDate(), t.getAssignedTo());
        });

        TaskResponse result = taskService.createTask(
                ownerId,
                projectId,
                new CreateTaskRequest("Assigned on create", null, null, null, null, editorId.toString())
        );

        InOrder ordered = inOrder(eventPublisher);
        ordered.verify(eventPublisher).publishTaskCreated(result, ownerId);
        ordered.verify(eventPublisher).publishTaskAssigned(result, null, ownerId);
    }

    @Test
    void updateTaskWithAssigneeShouldPublishTaskUpdatedAndTaskAssignedEventsWithPreviousAssigneeId() {
        UUID taskId = UUID.randomUUID();
        Task task = new Task(taskId, todoColumn, project, "Reassign me", null, TaskPriority.MEDIUM, null, editor);

        when(taskRepository.findByIdAccessibleByUserId(taskId, ownerId)).thenReturn(Optional.of(task));
        when(userRepository.findById(ownerId)).thenReturn(Optional.of(owner));
        when(taskRepository.saveAndFlush(task)).thenReturn(task);

        TaskResponse reassigned = taskService.updateTask(
                ownerId,
                taskId,
                new UpdateTaskRequest(
                        JsonNullable.undefined(),
                        JsonNullable.undefined(),
                        JsonNullable.undefined(),
                        JsonNullable.undefined(),
                        JsonNullable.of(ownerId)
                )
        );

        InOrder reassignOrder = inOrder(eventPublisher);
        reassignOrder.verify(eventPublisher).publishTaskUpdated(reassigned, ownerId);
        reassignOrder.verify(eventPublisher).publishTaskAssigned(reassigned, editorId, ownerId);

        TaskResponse unassigned = taskService.updateTask(
                ownerId,
                taskId,
                new UpdateTaskRequest(
                        JsonNullable.undefined(),
                        JsonNullable.undefined(),
                        JsonNullable.undefined(),
                        JsonNullable.undefined(),
                        JsonNullable.of(null)
                )
        );

        InOrder unassignOrder = inOrder(eventPublisher);
        unassignOrder.verify(eventPublisher).publishTaskUpdated(unassigned, ownerId);
        unassignOrder.verify(eventPublisher).publishTaskAssigned(unassigned, ownerId, ownerId);
    }

    @Test
    void failedTaskCreationOrUpdateShouldNeverPublishDomainEvent() {
        UUID outsiderId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        Task task = new Task(taskId, todoColumn, project, "Title", null, TaskPriority.MEDIUM, null, null);
        User outsider = new User(outsiderId, "outsider@example.com", "hash");

        when(taskRepository.findByIdAccessibleByUserId(taskId, ownerId)).thenReturn(Optional.of(task));
        when(userRepository.findById(outsiderId)).thenReturn(Optional.of(outsider));
        when(projectMemberRepository.existsByProjectIdAndUserId(projectId, outsiderId)).thenReturn(false);

        UpdateTaskRequest invalidAssignee = new UpdateTaskRequest(
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.undefined(),
                JsonNullable.of(outsiderId)
        );

        assertThatThrownBy(() -> taskService.updateTask(ownerId, taskId, invalidAssignee))
                .isInstanceOf(InvalidTaskException.class);

        verifyNoInteractions(eventPublisher);
    }

    @Test
    void updateTaskWithUnchangedAssigneeShouldPublishTaskUpdatedOnly() {
        UUID assignedTaskId = UUID.randomUUID();
        Task assignedTask = new Task(assignedTaskId, todoColumn, project, "Same assignee", null, TaskPriority.MEDIUM, null, editor);
        when(taskRepository.findByIdAccessibleByUserId(assignedTaskId, ownerId)).thenReturn(Optional.of(assignedTask));
        when(userRepository.findById(editorId)).thenReturn(Optional.of(editor));
        when(projectMemberRepository.existsByProjectIdAndUserId(projectId, editorId)).thenReturn(true);
        when(taskRepository.saveAndFlush(assignedTask)).thenReturn(assignedTask);

        TaskResponse updatedAssigned = taskService.updateTask(
                ownerId,
                assignedTaskId,
                new UpdateTaskRequest(
                        JsonNullable.of("Updated title"),
                        JsonNullable.undefined(),
                        JsonNullable.undefined(),
                        JsonNullable.undefined(),
                        JsonNullable.of(editorId)
                )
        );

        UUID unassignedTaskId = UUID.randomUUID();
        Task unassignedTask = new Task(unassignedTaskId, todoColumn, project, "Still unassigned", null, TaskPriority.MEDIUM, null, null);
        when(taskRepository.findByIdAccessibleByUserId(unassignedTaskId, ownerId)).thenReturn(Optional.of(unassignedTask));
        when(taskRepository.saveAndFlush(unassignedTask)).thenReturn(unassignedTask);

        TaskResponse updatedUnassigned = taskService.updateTask(
                ownerId,
                unassignedTaskId,
                new UpdateTaskRequest(
                        JsonNullable.of("Updated unassigned title"),
                        JsonNullable.undefined(),
                        JsonNullable.undefined(),
                        JsonNullable.undefined(),
                        JsonNullable.of(null)
                )
        );

        verify(eventPublisher).publishTaskUpdated(updatedAssigned, ownerId);
        verify(eventPublisher).publishTaskUpdated(updatedUnassigned, ownerId);
        verify(eventPublisher, never()).publishTaskAssigned(any(), any(), any());
    }
}
