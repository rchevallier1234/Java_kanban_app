package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.kanban.kanban_api.model.enums.ProjectRole;

import java.time.Instant;
import java.util.UUID;

public record ProjectSummaryResponse(
        UUID id,
        String name,
        String description,
        @JsonProperty("owner_id") UUID ownerId,
        @JsonProperty("created_at") Instant createdAt,
        @JsonProperty("updated_at") Instant updatedAt,
        @JsonProperty("current_user_role") ProjectRole currentUserRole
) {}
