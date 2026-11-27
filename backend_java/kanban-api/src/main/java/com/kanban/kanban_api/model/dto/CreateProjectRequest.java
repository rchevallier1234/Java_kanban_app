package com.kanban.kanban_api.model.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateProjectRequest(
        @NotBlank(message = "Project name is required and must be non-empty")
        @Size(max = 255, message = "Project name must not exceed 255 characters")
        @Schema(minLength = 1, maxLength = 255, example = "Website redesign")
        String name,

        @Size(max = 2000, message = "Project description must not exceed 2000 characters")
        @Schema(maxLength = 2000, nullable = true, example = "Kanban board for the website redesign")
        String description
) {
    public CreateProjectRequest {
        name = name != null ? name.trim() : null;
        if (description != null) {
            String trimmed = description.trim();
            description = trimmed.isEmpty() ? null : trimmed;
        }
    }
}
