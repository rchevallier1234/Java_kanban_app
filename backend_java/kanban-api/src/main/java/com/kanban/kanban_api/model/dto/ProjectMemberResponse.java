package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.kanban.kanban_api.model.enums.ProjectRole;

import java.time.Instant;
import java.util.UUID;

public record ProjectMemberResponse(
        UUID id,
        String email,
        String displayName,
        ProjectRole role,
        @JsonProperty("joined_at") Instant joinedAt
) {}
