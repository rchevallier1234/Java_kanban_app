package com.kanban.kanban_api.mapper;

import com.kanban.kanban_api.model.dto.LoginResponse;
import com.kanban.kanban_api.model.dto.RegisterResponse;
import com.kanban.kanban_api.model.entity.User;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class AuthMapperTest {

    private final AuthMapper authMapper = new AuthMapper();

    @Test
    void toRegisterResponseShouldMapIdAndEmail() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed");

        RegisterResponse response = authMapper.toRegisterResponse(user);

        assertThat(response.user().id()).isEqualTo(userId);
        assertThat(response.user().email()).isEqualTo("alice@example.com");
    }

    @Test
    void toLoginResponseShouldMapIdEmailAndCreatedAt() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed");

        LoginResponse response = authMapper.toLoginResponse(user);

        assertThat(response.user().id()).isEqualTo(userId);
        assertThat(response.user().email()).isEqualTo("alice@example.com");
        assertThat(response.user().createdAt()).isEqualTo(user.getCreatedAt());
    }
}
