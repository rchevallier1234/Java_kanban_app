package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonAnySetter;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.kanban.kanban_api.exception.InvalidTaskException;
import com.kanban.kanban_api.model.enums.TaskPriority;
import io.swagger.v3.oas.annotations.Hidden;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Size;
import org.openapitools.jackson.nullable.JsonNullable;

import java.time.Instant;
import java.util.UUID;

@JsonIgnoreProperties(ignoreUnknown = false)
@Schema(description = "Partial task update payload. At least one allowed field must be provided.")
public record UpdateTaskRequest(
        @Schema(minLength = 1, maxLength = 255, example = "Updated task title")
        JsonNullable<@Size(max = 255, message = "Task title must not exceed 255 characters") String> title,

        @Schema(maxLength = 2000, nullable = true, example = "Updated task description")
        JsonNullable<@Size(max = 2000, message = "Task description must not exceed 2000 characters") String> description,

        @Schema(nullable = true, example = "HIGH")
        JsonNullable<TaskPriority> priority,

        @JsonAlias("due_date")
        @Schema(nullable = true, example = "2026-12-31T23:59:59Z")
        JsonNullable<Instant> dueDate,

        @JsonAlias("assigned_to")
        @Schema(nullable = true, example = "20ad6810-9bb0-4fe4-9375-831081867cbb")
        JsonNullable<UUID> assignedTo
) {
    public UpdateTaskRequest {
        title = normalizeTitle(title);
        description = normalizeDescription(description);
        priority = priority == null ? JsonNullable.undefined() : priority;
        dueDate = dueDate == null ? JsonNullable.undefined() : dueDate;
        assignedTo = assignedTo == null ? JsonNullable.undefined() : assignedTo;
    }

    @JsonIgnore
    @AssertTrue(message = "Only title, description, priority, due_date, and assigned_to can be updated")
    public boolean isAtLeastOneFieldPresent() {
        return title.isPresent()
                || description.isPresent()
                || priority.isPresent()
                || dueDate.isPresent()
                || assignedTo.isPresent();
    }

    @JsonIgnore
    @AssertTrue(message = "Task title is required and must be non-empty")
    public boolean isTitleValidWhenPresent() {
        return !title.isPresent() || (title.get() != null && !title.get().isBlank());
    }

    @JsonAnySetter
    @Hidden
    public void rejectUnknownField(String name, Object value) {
        throw new InvalidTaskException("Only title, description, priority, due_date, and assigned_to can be updated");
    }

    private static JsonNullable<String> normalizeTitle(JsonNullable<String> title) {
        if (title == null) {
            return JsonNullable.undefined();
        }
        if (!title.isPresent() || title.get() == null) {
            return title;
        }
        return JsonNullable.of(title.get().trim());
    }

    private static JsonNullable<String> normalizeDescription(JsonNullable<String> description) {
        if (description == null) {
            return JsonNullable.undefined();
        }
        if (!description.isPresent() || description.get() == null) {
            return description;
        }
        String trimmed = description.get().trim();
        return JsonNullable.of(trimmed.isEmpty() ? null : trimmed);
    }
}
