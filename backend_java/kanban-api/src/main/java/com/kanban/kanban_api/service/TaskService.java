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
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

@Service
public class TaskService {

    private static final int MAX_DESCRIPTION_LENGTH = 2000;
    private static final String ALLOWED_UPDATE_FIELDS_MESSAGE =
            "Only title, description, priority, due_date, and assigned_to can be updated";

    private static final Logger log = LoggerFactory.getLogger(TaskService.class);

    private final TaskRepository taskRepository;
    private final ProjectRepository projectRepository;
    private final BoardColumnRepository boardColumnRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final UserRepository userRepository;
    private final TaskMapper taskMapper;
    private final EventPublisher eventPublisher;

    public TaskService(
            TaskRepository taskRepository,
            ProjectRepository projectRepository,
            BoardColumnRepository boardColumnRepository,
            ProjectMemberRepository projectMemberRepository,
            UserRepository userRepository,
            TaskMapper taskMapper,
            EventPublisher eventPublisher
    ) {
        this.taskRepository = taskRepository;
        this.projectRepository = projectRepository;
        this.boardColumnRepository = boardColumnRepository;
        this.projectMemberRepository = projectMemberRepository;
        this.userRepository = userRepository;
        this.taskMapper = taskMapper;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public TaskResponse createTask(UUID userId, UUID projectId, CreateTaskRequest request) {
        Project project = projectRepository.findByIdAccessibleByUserId(projectId, userId)
                .orElseThrow(ProjectNotFoundException::new);

        TaskPriority priority = parsePriority(request.priority());
        Instant dueDate = parseDueDate(request.dueDate());
        User assignee = resolveAssignee(request.assignedTo(), project);
        BoardColumn targetColumn = resolveTargetColumn(request.columnId(), projectId);

        Task task = new Task(
                targetColumn,
                project,
                request.title(),
                request.description(),
                priority,
                dueDate,
                assignee
        );
        Task savedTask = taskRepository.saveAndFlush(task);
        TaskResponse response = taskMapper.toResponse(savedTask, projectId);

        log.info("Task created: taskId={}, projectId={}, userId={}", savedTask.getId(), projectId, userId);

        eventPublisher.publishTaskCreated(response, userId);
        if (response.assignedTo() != null) {
            eventPublisher.publishTaskAssigned(response, null, userId);
        }

        return response;
    }

    @Transactional
    public TaskResponse updateTask(UUID userId, UUID taskId, UpdateTaskRequest request) {
        validateUpdateRequest(request);

        Task task = taskRepository.findByIdAccessibleByUserId(taskId, userId)
                .orElseThrow(TaskNotFoundException::new);

        UUID previousAssigneeId = task.getAssignedTo() != null ? task.getAssignedTo().getId() : null;

        TaskPriority priority = request.priority().isPresent()
                ? Objects.requireNonNullElse(request.priority().get(), TaskPriority.MEDIUM)
                : null;
        Instant dueDate = request.dueDate().isPresent()
                ? validateDueDate(request.dueDate().get())
                : null;
        User assignee = request.assignedTo().isPresent()
                ? resolveAssignee(request.assignedTo().get(), task.getProject())
                : null;

        if (request.title().isPresent()) {
            task.setTitle(request.title().get());
        }
        if (request.description().isPresent()) {
            task.setDescription(request.description().get());
        }
        if (request.priority().isPresent()) {
            task.setPriority(priority);
        }
        if (request.dueDate().isPresent()) {
            task.setDueDate(dueDate);
        }
        if (request.assignedTo().isPresent()) {
            task.setAssignedTo(assignee);
        }

        Task updatedTask = taskRepository.saveAndFlush(task);
        TaskResponse response = taskMapper.toResponse(updatedTask);
        log.info("Task updated: taskId={}, userId={}", taskId, userId);

        eventPublisher.publishTaskUpdated(response, userId);
        if (request.assignedTo().isPresent()
                && !Objects.equals(previousAssigneeId, response.assignedTo())) {
            eventPublisher.publishTaskAssigned(response, previousAssigneeId, userId);
        }

        return response;
    }

    @Transactional
    public TaskResponse updateTaskStatus(UUID userId, UUID taskId, UpdateTaskStatusRequest request) {
        UUID targetColumnId = parseRequiredUuid(
                request != null ? request.columnId() : null,
                "Column ID is required",
                "Column ID must be a valid UUID"
        );

        Task task = taskRepository.findByIdAccessibleByUserId(taskId, userId)
                .orElseThrow(TaskNotFoundException::new);

        BoardColumn targetColumn = boardColumnRepository.findById(targetColumnId)
                .orElseThrow(() -> new ColumnNotFoundException("Target column not found"));

        if (!targetColumn.getProject().getId().equals(task.getProject().getId())) {
            throw new InvalidTaskException("Target column does not belong to the same project");
        }

        task.setColumn(targetColumn);
        Task updatedTask = taskRepository.saveAndFlush(task);
        TaskResponse response = taskMapper.toResponse(updatedTask);
        log.info("Task status updated: taskId={}, columnId={}, userId={}", taskId, targetColumnId, userId);
        eventPublisher.publishTaskMoved(response, userId);
        return response;
    }

    @Transactional
    public void deleteTask(UUID userId, UUID taskId) {
        Task task = taskRepository.findByIdAccessibleByUserId(taskId, userId)
                .orElseThrow(TaskNotFoundException::new);

        UUID projectId = task.getProject().getId();
        taskRepository.delete(task);
        taskRepository.flush();
        log.info("Task deleted: taskId={}, userId={}", taskId, userId);
        eventPublisher.publishTaskDeleted(projectId, taskId, userId);
    }

    private TaskPriority parsePriority(String rawPriority) {
        if (rawPriority == null) {
            return TaskPriority.MEDIUM;
        }
        String normalized = rawPriority.trim().toUpperCase(Locale.ROOT);
        try {
            return TaskPriority.valueOf(normalized);
        } catch (IllegalArgumentException ex) {
            throw new InvalidTaskException("Priority must be one of: LOW, MEDIUM, HIGH, URGENT");
        }
    }

    private Instant parseDueDate(String rawDueDate) {
        if (rawDueDate == null || rawDueDate.isEmpty()) {
            return null;
        }
        String trimmed = rawDueDate.trim();
        if (trimmed.isEmpty()) {
            throw new InvalidTaskException("Due date must be a valid ISO date string");
        }

        Instant parsed = tryParseIsoInstant(trimmed);
        if (parsed == null) {
            throw new InvalidTaskException("Due date must be a valid ISO date string");
        }
        return validateDueDate(parsed);
    }

    private Instant validateDueDate(Instant dueDate) {
        if (dueDate == null) {
            return null;
        }
        if (dueDate.isBefore(Instant.now())) {
            throw new InvalidTaskException("Due date cannot be in the past");
        }
        return dueDate;
    }

    private Instant tryParseIsoInstant(String value) {
        try {
            return Instant.parse(value);
        } catch (DateTimeParseException ignored) {
            // Try offset date-time
        }
        try {
            return OffsetDateTime.parse(value).toInstant();
        } catch (DateTimeParseException ignored) {
            // Try ISO date
        }
        try {
            return LocalDate.parse(value).atStartOfDay(ZoneOffset.UTC).toInstant();
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    private User resolveAssignee(String rawAssignedTo, Project project) {
        UUID assigneeId = parseOptionalUuid(rawAssignedTo, "Assigned user ID must be a valid UUID");
        return resolveAssignee(assigneeId, project);
    }

    private User resolveAssignee(UUID assigneeId, Project project) {
        if (assigneeId == null) {
            return null;
        }

        User assignee = userRepository.findById(assigneeId)
                .orElseThrow(() -> new InvalidTaskException("Assigned user not found"));

        boolean isMember = project.getOwner().getId().equals(assigneeId)
                || projectMemberRepository.existsByProjectIdAndUserId(project.getId(), assigneeId);
        if (!isMember) {
            throw new InvalidTaskException("Assigned user is not a member of this project");
        }
        return assignee;
    }

    private BoardColumn resolveTargetColumn(String rawColumnId, UUID projectId) {
        UUID requestedColumnId = parseOptionalUuid(rawColumnId, "Column ID must be a valid UUID");

        List<BoardColumn> columns = boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId);
        if (columns.isEmpty()) {
            throw new InvalidTaskException("Project has no columns to attach task to");
        }

        if (requestedColumnId == null) {
            return columns.getFirst();
        }

        return columns.stream()
                .filter(column -> column.getId().equals(requestedColumnId))
                .findFirst()
                .orElseThrow(() -> new InvalidTaskException("Specified column does not belong to this project"));
    }

    private void validateUpdateRequest(UpdateTaskRequest request) {
        if (request == null || !request.isAtLeastOneFieldPresent()) {
            throw new InvalidTaskException(ALLOWED_UPDATE_FIELDS_MESSAGE);
        }

        if (request.title().isPresent()) {
            String title = request.title().get();
            if (title == null || title.isBlank()) {
                throw new InvalidTaskException("Task title is required and must be non-empty");
            }
            if (title.length() > Task.MAX_TITLE_LENGTH) {
                throw new InvalidTaskException("Task title must not exceed 255 characters");
            }
        }

        if (request.description().isPresent()) {
            String description = request.description().get();
            if (description != null && description.length() > MAX_DESCRIPTION_LENGTH) {
                throw new InvalidTaskException("Task description must not exceed 2000 characters");
            }
        }
    }

    private UUID parseRequiredUuid(String rawValue, String requiredMessage, String formatMessage) {
        if (rawValue == null || rawValue.isBlank()) {
            throw new InvalidTaskException(requiredMessage);
        }
        try {
            return UUID.fromString(rawValue.trim());
        } catch (IllegalArgumentException ex) {
            throw new InvalidTaskException(formatMessage);
        }
    }

    private UUID parseOptionalUuid(String rawValue, String errorMessage) {
        if (rawValue == null || rawValue.isEmpty()) {
            return null;
        }
        String trimmed = rawValue.trim();
        if (trimmed.isEmpty()) {
            throw new InvalidTaskException(errorMessage);
        }
        try {
            return UUID.fromString(trimmed);
        } catch (IllegalArgumentException ex) {
            throw new InvalidTaskException(errorMessage);
        }
    }
}
