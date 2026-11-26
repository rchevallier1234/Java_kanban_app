package com.kanban.kanban_api.mapper;

import com.kanban.kanban_api.model.dto.LoginResponse;
import com.kanban.kanban_api.model.dto.RegisterResponse;
import com.kanban.kanban_api.model.entity.User;
import org.springframework.stereotype.Component;

@Component
public class AuthMapper {

    public RegisterResponse toRegisterResponse(User user) {
        return new RegisterResponse(
                new RegisterResponse.RegisteredUser(
                        user.getId(),
                        user.getEmail()
                )
        );
    }

    public LoginResponse toLoginResponse(User user) {
        return new LoginResponse(
                new LoginResponse.LoggedInUser(
                        user.getId(),
                        user.getEmail(),
                        user.getCreatedAt()
                )
        );
    }
}
