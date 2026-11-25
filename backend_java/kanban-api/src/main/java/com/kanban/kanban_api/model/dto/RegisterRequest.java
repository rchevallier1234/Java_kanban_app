package com.kanban.kanban_api.model.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Email;

public record RegisterRequest(
    @NotBlank String username,
    
    @Email @NotBlank String email,

    @NotBlank String password,

    @NotBlank String confirmPassword
) {}