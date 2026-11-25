package com.kanban.kanban_api.service;

import com.kanban.kanban_api.model.dto.RegisterRequest;
import com.kanban.kanban_api.model.dto.LoginRequest;
import com.kanban.kanban_api.model.dto.AuthResponse;

import org.springframework.stereotype.Service;

@Service
public class AuthService {

    public AuthResponse registerUser(RegisterRequest request) {
        if (!request.password().equals(request.confirmPassword())) {
            throw new IllegalArgumentException("Password and confirm password do not match");
        }
        return new AuthResponse("token");
    }

    public AuthResponse loginUser(LoginRequest request) {
        return new AuthResponse("token");
    }
}
