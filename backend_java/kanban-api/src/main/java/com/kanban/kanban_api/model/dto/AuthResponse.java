package com.kanban.kanban_api.model.dto;

import jakarta.validation.constraints.NotBlank;

public record AuthResponse(
    @NotBlank String token
) {}
 