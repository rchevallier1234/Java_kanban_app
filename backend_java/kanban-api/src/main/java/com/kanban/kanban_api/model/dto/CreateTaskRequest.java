package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateTaskRequest(
        @NotBlank(message = "Task title is required and must be non-empty")
        @Size(max = 255, message = "Task title must not exceed 255 characters")
        @Schema(minLength = 1, maxLength = 255, example = "Create the profile page")
        String title,

        @Size(max = 2000, message = "Task description must not exceed 2000 characters")
        @Schema(maxLength = 2000, nullable = true, example = "Connect the profile form to the API")
        String description,

        @JsonAlias("column_id")
        @Schema(format = "uuid", nullable = true, description = "Target column. Defaults to the first project column when omitted", example = "607750d5-0155-41fd-a402-aa20f35ddcfd")
        String columnId,

        @Schema(allowableValues = {"LOW", "MEDIUM", "HIGH", "URGENT"}, defaultValue = "MEDIUM", nullable = true, example = "MEDIUM")
        String priority,

        @JsonAlias("due_date")
        @Schema(format = "date-time", nullable = true, example = "2026-12-31T23:59:59.000Z")
        String dueDate,

        @JsonAlias("assigned_to")
        @Schema(format = "uuid", nullable = true, example = "20ad6810-9bb0-4fe4-9375-831081867cbb")
        String assignedTo
) {
    public CreateTaskRequest {
        title = title != null ? title.trim() : null;
        if (description != null) {
            String trimmed = description.trim();
            description = trimmed.isEmpty() ? null : trimmed;
        }
    }
}
