package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;

import java.util.List;

@Schema(description = "Column reorder payload accepting either columns items or ordered columnIds")
public record ReorderColumnsRequest(
        @Valid
        @Schema(description = "Ordered list of column items with optional order_index")
        List<ColumnOrderItem> columns,

        @JsonAlias("column_ids")
        @Schema(description = "Ordered list of column UUIDs")
        List<String> columnIds
) {}
