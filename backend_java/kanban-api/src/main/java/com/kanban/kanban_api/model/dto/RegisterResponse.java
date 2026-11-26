package com.kanban.kanban_api.model.dto;

import java.util.UUID;

public record RegisterResponse(
        RegisteredUser user
) {
    public record RegisteredUser(
            UUID id,
            String email
    ) {}
}
