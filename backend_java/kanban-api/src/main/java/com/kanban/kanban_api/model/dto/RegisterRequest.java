package com.kanban.kanban_api.model.dto;

import com.kanban.kanban_api.validation.MaxUtf8Bytes;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
        @NotBlank(message = "A valid email is required")
        @Size(max = 255, message = "A valid email is required")
        @Email(regexp = "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", message = "A valid email is required")
        @Schema(format = "email", maxLength = 255, example = "test@example.com")
        String email,

        @NotNull(message = "Password must contain at least 12 characters")
        @Size(min = 12, max = 256, message = "Password must contain at least 12 characters and not exceed 256 characters")
        @MaxUtf8Bytes(value = 72, message = "Password must not exceed 72 bytes")
        @Schema(format = "password", minLength = 12, maxLength = 72, accessMode = Schema.AccessMode.WRITE_ONLY, example = "SecurePassword123!")
        String password
) {
    public RegisterRequest {
        email = email != null ? email.trim() : null;
    }
}
