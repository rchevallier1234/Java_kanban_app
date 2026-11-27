package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Optional payload for deleting a non-empty column")
public record DeleteColumnRequest(
        @JsonAlias("move_to_column_id")
        @Schema(format = "uuid", nullable = true, description = "Target column UUID to move existing tasks to")
        String moveToColumnId,

        @Schema(nullable = true, description = "Delete tasks along with the column when true")
        Boolean cascade
) {}
