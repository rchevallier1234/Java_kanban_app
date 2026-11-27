package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.kanban.kanban_api.model.enums.TaskPriority;

import java.time.Instant;
import java.util.UUID;

public record TaskResponse(
        UUID id,
        @JsonProperty("column_id") UUID columnId,
        @JsonProperty("project_id") UUID projectId,
        String title,
        String description,
        TaskPriority priority,
        @JsonProperty("due_date") Instant dueDate,
        @JsonProperty("assigned_to") UUID assignedTo,
        @JsonProperty("created_at") Instant createdAt,
        @JsonProperty("updated_at") Instant updatedAt
) {}
