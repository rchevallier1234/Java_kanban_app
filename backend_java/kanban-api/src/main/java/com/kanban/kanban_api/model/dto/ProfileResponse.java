package com.kanban.kanban_api.model.dto;

import java.time.Instant;
import java.util.UUID;

public record ProfileResponse(
        UserProfile user
) {
    public record UserProfile(
            UUID id,
            String displayName,
            String email,
            Instant createdAt,
            Instant updatedAt
    ) {}
}
