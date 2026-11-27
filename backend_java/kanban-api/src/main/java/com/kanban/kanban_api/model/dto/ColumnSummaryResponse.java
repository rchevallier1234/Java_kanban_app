package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.Instant;
import java.util.UUID;

public record ColumnSummaryResponse(
        UUID id,
        @JsonProperty("project_id") UUID projectId,
        String name,
        @JsonProperty("order_index") int orderIndex,
        @JsonProperty("created_at") Instant createdAt
) {}
