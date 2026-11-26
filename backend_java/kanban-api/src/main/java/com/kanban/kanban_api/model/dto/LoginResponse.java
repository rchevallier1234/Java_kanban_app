package com.kanban.kanban_api.model.dto;

import java.time.Instant;
import java.util.UUID;

public record LoginResponse(
        LoggedInUser user
) {
    public record LoggedInUser(
            UUID id,
            String email,
            Instant createdAt
    ) {}
}
