package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public record ColumnOrderItem(
        @NotBlank(message = "Each column item must have a valid column ID")
        @Schema(format = "uuid", example = "607750d5-0155-41fd-a402-aa20f35ddcfd")
        String id,

        @JsonAlias("order_index")
        @Min(value = 0, message = "Column order_index must be a non-negative integer")
        @Schema(minimum = "0", nullable = true, example = "0")
        Integer orderIndex
) {
    public ColumnOrderItem {
        id = id != null ? id.trim() : null;
    }
}
