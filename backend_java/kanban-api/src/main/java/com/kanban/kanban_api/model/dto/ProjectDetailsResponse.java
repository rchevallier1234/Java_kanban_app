package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.kanban.kanban_api.model.enums.ProjectRole;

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
        @JsonProperty("current_user_role") ProjectRole currentUserRole,
        List<ColumnResponse> columns,
        List<ProjectMemberResponse> members
) {
    public ProjectDetailsResponse {
        columns = columns == null ? List.of() : List.copyOf(columns);
        members = members == null ? List.of() : List.copyOf(members);
    }
}
