package com.kanban.kanban_api.model.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateProfileRequest(
        @Size(max = 100, message = "Display name must not exceed 100 characters")
        @Schema(maxLength = 100, nullable = true, example = "Marie Dupont")
        String displayName,

        @NotBlank(message = "A valid email address is required")
        @Size(max = 255, message = "A valid email address is required")
        @Email(regexp = "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", message = "A valid email address is required")
        @Schema(format = "email", maxLength = 255, example = "marie.dupont@example.com")
        String email
) {
    public UpdateProfileRequest {
        displayName = displayName != null ? displayName.trim() : null;
        email = email != null ? email.trim() : null;
    }
}
