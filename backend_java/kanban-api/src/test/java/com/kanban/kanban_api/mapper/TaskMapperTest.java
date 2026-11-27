package com.kanban.kanban_api.mapper;

import com.kanban.kanban_api.model.dto.TaskResponse;
import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Project;
import com.kanban.kanban_api.model.entity.Task;
import com.kanban.kanban_api.model.enums.TaskPriority;
import com.kanban.kanban_api.model.entity.User;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class TaskMapperTest {

    private final TaskMapper taskMapper = new TaskMapper();

    @Test
    void toResponseShouldMapAllTaskFields() {
        UUID ownerId = UUID.randomUUID();
        UUID assigneeId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID columnId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        Instant dueDate = Instant.parse("2026-12-31T23:59:59Z");

        User owner = new User(ownerId, "owner@example.com", "hash");
        User assignee = new User(assigneeId, "editor@example.com", "hash");
        Project project = new Project(projectId, "Roadmap", null, owner);
        BoardColumn column = new BoardColumn(columnId, project, "To Do", 0);
        Task task = new Task(taskId, column, project, "Create API", "Add endpoints", TaskPriority.HIGH, dueDate, assignee);

        TaskResponse response = taskMapper.toResponse(task);

        assertThat(response.id()).isEqualTo(taskId);
        assertThat(response.columnId()).isEqualTo(columnId);
        assertThat(response.projectId()).isEqualTo(projectId);
        assertThat(response.title()).isEqualTo("Create API");
        assertThat(response.description()).isEqualTo("Add endpoints");
        assertThat(response.priority()).isEqualTo(TaskPriority.HIGH);
        assertThat(response.dueDate()).isEqualTo(dueDate);
        assertThat(response.assignedTo()).isEqualTo(assigneeId);
    }

    @Test
    void toResponseShouldHandleNullOptionalFields() {
        UUID ownerId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID columnId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();

        User owner = new User(ownerId, "owner@example.com", "hash");
        Project project = new Project(projectId, "Roadmap", null, owner);
        BoardColumn column = new BoardColumn(columnId, project, "To Do", 0);
        Task task = new Task(taskId, column, project, "Minimal task", null, TaskPriority.MEDIUM, null, null);

        TaskResponse response = taskMapper.toResponse(task, projectId);

        assertThat(response.id()).isEqualTo(taskId);
        assertThat(response.projectId()).isEqualTo(projectId);
        assertThat(response.columnId()).isEqualTo(columnId);
        assertThat(response.description()).isNull();
        assertThat(response.priority()).isEqualTo(TaskPriority.MEDIUM);
        assertThat(response.dueDate()).isNull();
        assertThat(response.assignedTo()).isNull();
    }
}
