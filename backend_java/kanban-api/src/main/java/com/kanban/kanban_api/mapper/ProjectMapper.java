package com.kanban.kanban_api.mapper;

import com.kanban.kanban_api.model.dto.ColumnResponse;
import com.kanban.kanban_api.model.dto.ProjectDetailsResponse;
import com.kanban.kanban_api.model.dto.ProjectMemberResponse;
import com.kanban.kanban_api.model.dto.ProjectSummaryResponse;
import com.kanban.kanban_api.model.dto.TaskResponse;
import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Project;
import com.kanban.kanban_api.model.entity.ProjectMember;
import com.kanban.kanban_api.model.enums.ProjectRole;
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

    private final TaskMapper taskMapper;

    public ProjectMapper(TaskMapper taskMapper) {
        this.taskMapper = taskMapper;
    }

    public ProjectSummaryResponse toSummaryResponse(Project project, ProjectRole currentUserRole) {
        return new ProjectSummaryResponse(
                project.getId(),
                project.getName(),
                project.getDescription(),
                project.getOwner().getId(),
                project.getCreatedAt(),
                project.getUpdatedAt(),
                currentUserRole
        );
    }

    public ProjectDetailsResponse toDetailsResponse(
            Project project,
            ProjectRole currentUserRole,
            List<BoardColumn> columns,
            List<Task> tasks,
            List<ProjectMember> members
    ) {
        Map<UUID, List<TaskResponse>> tasksByColumn = new LinkedHashMap<>();
        for (Task task : tasks) {
            TaskResponse taskResponse = taskMapper.toResponse(task, project.getId());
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
                currentUserRole,
                columnResponses,
                memberResponses
        );
    }

    private List<ProjectMemberResponse> buildMemberResponses(Project project, List<ProjectMember> members) {
        List<ProjectMemberResponse> responses = new ArrayList<>(members.size() + 1);
        User owner = project.getOwner();
        responses.add(new ProjectMemberResponse(
                owner.getId(),
                owner.getEmail(),
                owner.getDisplayName(),
                ProjectRole.OWNER,
                project.getCreatedAt()
        ));

        for (ProjectMember member : members) {
            User memberUser = member.getUser();
            responses.add(new ProjectMemberResponse(
                    memberUser.getId(),
                    memberUser.getEmail(),
                    memberUser.getDisplayName(),
                    member.getRole(),
                    member.getJoinedAt()
            ));
        }
        return responses;
    }
}
