package com.kanban.kanban_api.mapper;

import com.kanban.kanban_api.model.dto.ProjectDetailsResponse;
import com.kanban.kanban_api.model.dto.ProjectDetailsResponse.ColumnResponse;
import com.kanban.kanban_api.model.dto.ProjectDetailsResponse.ProjectMemberResponse;
import com.kanban.kanban_api.model.dto.ProjectDetailsResponse.TaskResponse;
import com.kanban.kanban_api.model.dto.ProjectSummaryResponse;
import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Project;
import com.kanban.kanban_api.model.entity.ProjectMember;
import com.kanban.kanban_api.model.entity.ProjectRole;
import com.kanban.kanban_api.model.entity.Task;
import com.kanban.kanban_api.model.entity.User;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
public class ProjectMapper {

    public ProjectSummaryResponse toSummaryResponse(Project project, ProjectRole currentUserRole) {
        return new ProjectSummaryResponse(
                project.getId(),
                project.getName(),
                project.getDescription(),
                project.getOwner().getId(),
                project.getCreatedAt(),
                project.getUpdatedAt(),
                currentUserRole.name()
        );
    }

    public ProjectDetailsResponse toDetailsResponse(
            Project project,
            ProjectRole currentUserRole,
            List<BoardColumn> columns,
            List<Task> tasks,
            List<ProjectMember> members
    ) {
        List<TaskResponse> taskResponses = tasks.stream()
                .map(task -> toTaskResponse(task, project.getId()))
                .toList();

        Map<UUID, List<TaskResponse>> tasksByColumn = new LinkedHashMap<>();
        for (TaskResponse taskResponse : taskResponses) {
            tasksByColumn.computeIfAbsent(taskResponse.columnId(), _ -> new ArrayList<>())
                    .add(taskResponse);
        }

        List<ColumnResponse> columnResponses = columns.stream()
                .map(column -> new ColumnResponse(
                        column.getId(),
                        project.getId(),
                        column.getName(),
                        column.getOrderIndex(),
                        column.getCreatedAt(),
                        tasksByColumn.getOrDefault(column.getId(), List.of())
                ))
                .toList();

        List<ProjectMemberResponse> memberResponses = buildMemberResponses(project, members);

        return new ProjectDetailsResponse(
                project.getId(),
                project.getName(),
                project.getDescription(),
                project.getOwner().getId(),
                project.getCreatedAt(),
                project.getUpdatedAt(),
                currentUserRole.name(),
                columnResponses,
                taskResponses,
                memberResponses
        );
    }

    private TaskResponse toTaskResponse(Task task, UUID projectId) {
        return new TaskResponse(
                task.getId(),
                task.getColumn().getId(),
                projectId,
                task.getTitle(),
                task.getDescription(),
                task.getPriority().name(),
                task.getDueDate(),
                task.getAssignedTo() != null ? task.getAssignedTo().getId() : null,
                task.getCreatedAt(),
                task.getUpdatedAt()
        );
    }

    private List<ProjectMemberResponse> buildMemberResponses(Project project, List<ProjectMember> members) {
        List<ProjectMemberResponse> responses = new ArrayList<>(members.size() + 1);
        User owner = project.getOwner();
        responses.add(new ProjectMemberResponse(
                owner.getId(),
                owner.getEmail(),
                owner.getDisplayName(),
                ProjectRole.OWNER.name(),
                project.getCreatedAt()
        ));

        for (ProjectMember member : members) {
            User memberUser = member.getUser();
            responses.add(new ProjectMemberResponse(
                    memberUser.getId(),
                    memberUser.getEmail(),
                    memberUser.getDisplayName(),
                    member.getRole().name(),
                    member.getJoinedAt()
            ));
        }
        return responses;
    }
}
