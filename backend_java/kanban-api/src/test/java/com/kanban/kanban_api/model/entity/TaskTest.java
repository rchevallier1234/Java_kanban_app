package com.kanban.kanban_api.model.entity;

import com.kanban.kanban_api.model.enums.TaskPriority;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TaskTest {

    private final User owner = new User(UUID.randomUUID(), "owner@example.com", "hashed-password");
    private final Project project = new Project(UUID.randomUUID(), "Board", null, owner);
    private final BoardColumn column = new BoardColumn(UUID.randomUUID(), project, "To Do", 0);

    @Test
    void constructorShouldNormalizeTitleDescriptionAndDefaultPriority() {
        Instant dueDate = Instant.parse("2026-12-31T23:59:59Z");
        Task task = new Task(column, project, "  Implement task API  ", "  Some details  ", null, dueDate, owner);

        assertThat(task.getId()).isNull();
        assertThat(task.getColumn()).isSameAs(column);
        assertThat(task.getProject()).isSameAs(project);
        assertThat(task.getTitle()).isEqualTo("Implement task API");
        assertThat(task.getDescription()).isEqualTo("Some details");
        assertThat(task.getPriority()).isEqualTo(TaskPriority.MEDIUM);
        assertThat(task.getDueDate()).isEqualTo(dueDate);
        assertThat(task.getAssignedTo()).isSameAs(owner);
    }

    @Test
    void descriptionShouldNormalizeBlankToNull() {
        Task task = new Task(column, project, "Task", "   ", TaskPriority.LOW, null, null);
        assertThat(task.getDescription()).isNull();

        task.setDescription("  Updated  ");
        assertThat(task.getDescription()).isEqualTo("Updated");

        task.setDescription("   ");
        assertThat(task.getDescription()).isNull();
    }

    @Test
    void constructorAndSettersShouldFailFastOnInvalidValues() {
        assertThatThrownBy(() -> new Task(null, project, "Title", null, TaskPriority.MEDIUM, null, null))
                .isInstanceOf(NullPointerException.class)
                .hasMessage("column must not be null");

        assertThatThrownBy(() -> new Task(column, null, "Title", null, TaskPriority.MEDIUM, null, null))
                .isInstanceOf(NullPointerException.class)
                .hasMessage("project must not be null");

        assertThatThrownBy(() -> new Task(column, project, null, null, TaskPriority.MEDIUM, null, null))
                .isInstanceOf(NullPointerException.class)
                .hasMessage("title must not be null");

        assertThatThrownBy(() -> new Task(column, project, "   ", null, TaskPriority.MEDIUM, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Task title must not be blank");

        assertThatThrownBy(() -> new Task(column, project, "a".repeat(256), null, TaskPriority.MEDIUM, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Task title must not exceed 255 characters");

        Task task = new Task(column, project, "Valid", null, TaskPriority.MEDIUM, null, null);
        assertThatThrownBy(() -> task.setColumn(null))
                .isInstanceOf(NullPointerException.class)
                .hasMessage("column must not be null");
        assertThatThrownBy(() -> task.setPriority(null))
                .isInstanceOf(NullPointerException.class)
                .hasMessage("priority must not be null");
    }
}
