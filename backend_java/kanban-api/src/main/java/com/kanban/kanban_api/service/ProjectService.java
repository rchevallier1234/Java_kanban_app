package com.kanban.kanban_api.service;

import com.kanban.kanban_api.exception.InvalidFilterException;
import com.kanban.kanban_api.exception.ProjectNotFoundException;
import com.kanban.kanban_api.exception.UserNotFoundException;
import com.kanban.kanban_api.mapper.ProjectMapper;
import com.kanban.kanban_api.model.dto.CreateProjectRequest;
import com.kanban.kanban_api.model.dto.ProjectDetailsResponse;
import com.kanban.kanban_api.model.dto.ProjectSummaryResponse;
import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Project;
import com.kanban.kanban_api.model.entity.ProjectMember;
import com.kanban.kanban_api.model.entity.ProjectRole;
import com.kanban.kanban_api.model.entity.Task;
import com.kanban.kanban_api.model.entity.TaskPriority;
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
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class ProjectService {

    public static final List<String> DEFAULT_COLUMN_NAMES = List.of("To Do", "In Progress", "Done");

    private static final Logger log = LoggerFactory.getLogger(ProjectService.class);

    private final ProjectRepository projectRepository;
    private final BoardColumnRepository boardColumnRepository;
    private final TaskRepository taskRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final UserRepository userRepository;
    private final ProjectMapper projectMapper;

    public ProjectService(
            ProjectRepository projectRepository,
            BoardColumnRepository boardColumnRepository,
            TaskRepository taskRepository,
            ProjectMemberRepository projectMemberRepository,
            UserRepository userRepository,
            ProjectMapper projectMapper
    ) {
        this.projectRepository = projectRepository;
        this.boardColumnRepository = boardColumnRepository;
        this.taskRepository = taskRepository;
        this.projectMemberRepository = projectMemberRepository;
        this.userRepository = userRepository;
        this.projectMapper = projectMapper;
    }

    @Transactional
    public ProjectSummaryResponse createProject(UUID userId, CreateProjectRequest request) {
        User owner = userRepository.findById(userId)
                .orElseThrow(UserNotFoundException::new);

        Project project = new Project(request.name(), request.description(), owner);
        Project savedProject = projectRepository.save(project);

        List<BoardColumn> defaultColumns = new ArrayList<>(DEFAULT_COLUMN_NAMES.size());
        for (int i = 0; i < DEFAULT_COLUMN_NAMES.size(); i++) {
            defaultColumns.add(new BoardColumn(savedProject, DEFAULT_COLUMN_NAMES.get(i), i));
        }
        boardColumnRepository.saveAll(defaultColumns);

        log.info("Project created: projectId={}, userId={}", savedProject.getId(), userId);
        return projectMapper.toSummaryResponse(savedProject, ProjectRole.OWNER);
    }

    @Transactional(readOnly = true)
    public List<ProjectSummaryResponse> getProjects(UUID userId) {
        List<Project> projects = projectRepository.findAllAccessibleByUserId(userId);
        if (projects.isEmpty()) {
            return List.of();
        }

        List<UUID> sharedProjectIds = projects.stream()
                .filter(project -> !project.getOwner().getId().equals(userId))
                .map(Project::getId)
                .toList();

        Map<UUID, ProjectRole> memberRoles = sharedProjectIds.isEmpty()
                ? Map.of()
                : projectMemberRepository.findByProjectIdsAndUserId(sharedProjectIds, userId).stream()
                        .collect(Collectors.toMap(
                                member -> member.getId().getProjectId(),
                                ProjectMember::getRole
                        ));

        return projects.stream()
                .map(project -> {
                    ProjectRole role = project.getOwner().getId().equals(userId)
                            ? ProjectRole.OWNER
                            : memberRoles.getOrDefault(project.getId(), ProjectRole.EDITOR);
                    return projectMapper.toSummaryResponse(project, role);
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public ProjectDetailsResponse getProjectById(
            UUID userId,
            UUID projectId,
            String priorityFilter,
            String dueDateFilter
    ) {
        Project project = projectRepository.findByIdAccessibleByUserId(projectId, userId)
                .orElseThrow(ProjectNotFoundException::new);

        TaskPriority priority = parsePriority(priorityFilter);
        LocalDate dueDate = parseDueDate(dueDateFilter);

        return buildProjectDetails(userId, project, priority, dueDate);
    }

    @Transactional(readOnly = true)
    public List<ProjectDetailsResponse> getProjectsWithDetails(UUID userId) {
        List<Project> projects = projectRepository.findAllAccessibleByUserId(userId);
        return projects.stream()
                .map(project -> buildProjectDetails(userId, project, null, null))
                .toList();
    }

    private ProjectDetailsResponse buildProjectDetails(
            UUID userId,
            Project project,
            TaskPriority priority,
            LocalDate dueDate
    ) {
        UUID projectId = project.getId();
        List<BoardColumn> columns = boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId);
        List<Task> tasks = fetchFilteredTasks(projectId, priority, dueDate);
        List<ProjectMember> members = projectMemberRepository.findByProjectIdWithUserOrderByJoinedAtAsc(projectId);

        ProjectRole currentUserRole = resolveCurrentUserRole(userId, project, members);
        return projectMapper.toDetailsResponse(project, currentUserRole, columns, tasks, members);
    }

    private List<Task> fetchFilteredTasks(UUID projectId, TaskPriority priority, LocalDate dueDate) {
        if (dueDate != null) {
            Instant start = dueDate.atStartOfDay(ZoneOffset.UTC).toInstant();
            Instant end = dueDate.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();
            if (priority != null) {
                return taskRepository.findByProjectIdAndPriorityAndDueDateGreaterThanEqualAndDueDateLessThanOrderByCreatedAtAsc(
                        projectId, priority, start, end
                );
            }
            return taskRepository.findByProjectIdAndDueDateGreaterThanEqualAndDueDateLessThanOrderByCreatedAtAsc(
                    projectId, start, end
            );
        }

        if (priority != null) {
            return taskRepository.findByProjectIdAndPriorityOrderByCreatedAtAsc(projectId, priority);
        }

        return taskRepository.findByProjectIdOrderByCreatedAtAsc(projectId);
    }

    private ProjectRole resolveCurrentUserRole(UUID userId, Project project, List<ProjectMember> members) {
        if (project.getOwner().getId().equals(userId)) {
            return ProjectRole.OWNER;
        }
        return members.stream()
                .filter(member -> member.getUser().getId().equals(userId))
                .map(ProjectMember::getRole)
                .findFirst()
                .orElse(ProjectRole.EDITOR);
    }

    private TaskPriority parsePriority(String priorityFilter) {
        if (priorityFilter == null || priorityFilter.isBlank()) {
            return null;
        }
        String normalized = priorityFilter.trim().toUpperCase(Locale.ROOT);
        try {
            return TaskPriority.valueOf(normalized);
        } catch (IllegalArgumentException ex) {
            throw new InvalidFilterException("Priority filter must be one of: LOW, MEDIUM, HIGH, URGENT");
        }
    }

    private LocalDate parseDueDate(String dueDateFilter) {
        if (dueDateFilter == null || dueDateFilter.isBlank()) {
            return null;
        }
        String trimmed = dueDateFilter.trim();
        try {
            return LocalDate.parse(trimmed);
        } catch (DateTimeParseException ignored) {
            // Try full ISO-8601 instant or offset date-time
        }
        try {
            return Instant.parse(trimmed).atZone(ZoneOffset.UTC).toLocalDate();
        } catch (DateTimeParseException ignored) {
            // Try offset date-time
        }
        try {
            return OffsetDateTime.parse(trimmed).withOffsetSameInstant(ZoneOffset.UTC).toLocalDate();
        } catch (DateTimeParseException ex) {
            throw new InvalidFilterException("Due date filter must be a valid date string");
        }
    }
}
