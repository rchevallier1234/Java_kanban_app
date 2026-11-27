package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ProjectDetailsResponse(
        UUID id,
        String name,
        String description,
        @JsonProperty("owner_id") UUID ownerId,
        @JsonProperty("created_at") Instant createdAt,
        @JsonProperty("updated_at") Instant updatedAt,
        @JsonProperty("current_user_role") String currentUserRole,
        List<ColumnResponse> columns,
        List<TaskResponse> tasks,
        List<ProjectMemberResponse> members
) {
    public record ColumnResponse(
            UUID id,
            @JsonProperty("project_id") UUID projectId,
            String name,
            @JsonProperty("order_index") int orderIndex,
            @JsonProperty("created_at") Instant createdAt,
            List<TaskResponse> tasks
    ) {}

    public record TaskResponse(
            UUID id,
            @JsonProperty("column_id") UUID columnId,
            @JsonProperty("project_id") UUID projectId,
            String title,
            String description,
            String priority,
            @JsonProperty("due_date") Instant dueDate,
            @JsonProperty("assigned_to") UUID assignedTo,
            @JsonProperty("created_at") Instant createdAt,
            @JsonProperty("updated_at") Instant updatedAt
    ) {}

    public record ProjectMemberResponse(
            UUID id,
            String email,
            String displayName,
            String role,
            @JsonProperty("joined_at") Instant joinedAt
    ) {}
}
