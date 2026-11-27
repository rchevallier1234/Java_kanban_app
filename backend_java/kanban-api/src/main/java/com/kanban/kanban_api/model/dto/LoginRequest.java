package com.kanban.kanban_api.model.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;

public record LoginRequest(
        @NotBlank(message = "A valid email is required")
        @Size(max = 255, message = "A valid email is required")
        @Email(regexp = "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", message = "A valid email is required")
        @Schema(format = "email", maxLength = 255, example = "test@example.com")
        String email,

        @Size(max = 256, message = "Password must not exceed 256 characters")
        @NotEmpty(message = "Password is required")
        @Schema(format = "password", accessMode = Schema.AccessMode.WRITE_ONLY, example = "SecurePassword123!")
        String password
) {
    public LoginRequest {
        email = email != null ? email.trim() : null;
    }
}
