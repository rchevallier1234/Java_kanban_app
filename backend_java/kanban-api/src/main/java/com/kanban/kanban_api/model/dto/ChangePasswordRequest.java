package com.kanban.kanban_api.model.dto;

import com.kanban.kanban_api.validation.MaxUtf8Bytes;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ChangePasswordRequest(
        @Size(max = 256, message = "Password must not exceed 256 characters")
        @NotEmpty(message = "Current password is required")
        @Schema(format = "password", accessMode = Schema.AccessMode.WRITE_ONLY, example = "SecurePassword123!")
        String currentPassword,

        @NotNull(message = "New password must contain at least 12 characters")
        @Size(min = 12, max = 256, message = "New password must contain at least 12 characters and not exceed 256 characters")
        @MaxUtf8Bytes(value = 72, message = "New password must not exceed 72 bytes")
        @Schema(format = "password", minLength = 12, maxLength = 72, accessMode = Schema.AccessMode.WRITE_ONLY, example = "NewSecurePassword456!")
        String newPassword
) {}
