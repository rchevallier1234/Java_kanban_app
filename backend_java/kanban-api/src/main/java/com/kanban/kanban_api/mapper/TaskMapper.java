package com.kanban.kanban_api.mapper;

import com.kanban.kanban_api.model.dto.TaskResponse;
import com.kanban.kanban_api.model.entity.Task;
import org.springframework.stereotype.Component;

import java.util.UUID;

@Component
public class TaskMapper {

    public TaskResponse toResponse(Task task) {
        return toResponse(task, task.getProject().getId());
    }

    public TaskResponse toResponse(Task task, UUID projectId) {
        return new TaskResponse(
                task.getId(),
                task.getColumn().getId(),
                projectId,
                task.getTitle(),
                task.getDescription(),
                task.getPriority(),
                task.getDueDate(),
                task.getAssignedTo() != null ? task.getAssignedTo().getId() : null,
                task.getCreatedAt(),
                task.getUpdatedAt()
        );
    }
}
