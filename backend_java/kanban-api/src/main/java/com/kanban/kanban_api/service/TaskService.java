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
import java.util.UUID;

@Service
public class TaskService {

    private static final Logger log = LoggerFactory.getLogger(TaskService.class);

    private final TaskRepository taskRepository;
    private final ProjectRepository projectRepository;
    private final BoardColumnRepository boardColumnRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final UserRepository userRepository;
    private final TaskMapper taskMapper;

    public TaskService(
            TaskRepository taskRepository,
            ProjectRepository projectRepository,
            BoardColumnRepository boardColumnRepository,
            ProjectMemberRepository projectMemberRepository,
            UserRepository userRepository,
            TaskMapper taskMapper
    ) {
        this.taskRepository = taskRepository;
        this.projectRepository = projectRepository;
        this.boardColumnRepository = boardColumnRepository;
        this.projectMemberRepository = projectMemberRepository;
        this.userRepository = userRepository;
        this.taskMapper = taskMapper;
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

        log.info("Task created: taskId={}, projectId={}, userId={}", savedTask.getId(), projectId, userId);
        return taskMapper.toResponse(savedTask, projectId);
    }

    @Transactional
    public void deleteTask(UUID userId, UUID taskId) {
        Task task = taskRepository.findByIdAccessibleByUserId(taskId, userId)
                .orElseThrow(TaskNotFoundException::new);

        taskRepository.delete(task);
        taskRepository.flush();
        log.info("Task deleted: taskId={}, userId={}", taskId, userId);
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
        if (parsed.isBefore(Instant.now())) {
            throw new InvalidTaskException("Due date cannot be in the past");
        }
        return parsed;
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
