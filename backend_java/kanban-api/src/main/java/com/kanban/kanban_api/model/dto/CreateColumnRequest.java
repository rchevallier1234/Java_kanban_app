package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateColumnRequest(
        @NotBlank(message = "Column name is required and must be non-empty")
        @Size(max = 255, message = "Column name must not exceed 255 characters")
        @Schema(minLength = 1, maxLength = 255, example = "QA Review")
        String name,

        @JsonAlias("order_index")
        @Min(value = 0, message = "Order index must be a non-negative integer")
        @Schema(minimum = "0", nullable = true, description = "Optional position index. Auto-incremented when omitted", example = "3")
        Integer orderIndex
) {
    public CreateColumnRequest {
        name = name != null ? name.trim() : null;
    }
}
