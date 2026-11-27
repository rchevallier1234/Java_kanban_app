package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;

public record UpdateTaskStatusRequest(
        @NotBlank(message = "Column ID is required")
        @JsonAlias("column_id")
        @Schema(format = "uuid", example = "607750d5-0155-41fd-a402-aa20f35ddcfd")
        String columnId
) {
    public UpdateTaskStatusRequest {
        columnId = columnId != null ? columnId.trim() : null;
    }
}
