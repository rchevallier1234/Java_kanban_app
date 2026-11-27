package com.kanban.kanban_api.model.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

public record DeleteAccountRequest(
        @Size(max = 256, message = "Password must not exceed 256 characters")
        @NotEmpty(message = "Password is required")
        @Schema(format = "password", accessMode = Schema.AccessMode.WRITE_ONLY, example = "SecurePassword123!")
        String password
) {}
