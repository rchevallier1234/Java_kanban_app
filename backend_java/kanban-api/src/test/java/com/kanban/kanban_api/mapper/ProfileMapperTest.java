package com.kanban.kanban_api.mapper;

import com.kanban.kanban_api.model.dto.ProfileExportResponse;
import com.kanban.kanban_api.model.dto.ProfileResponse;
import com.kanban.kanban_api.model.entity.User;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class ProfileMapperTest {

    private final ProfileMapper profileMapper = new ProfileMapper();

    @Test
    void toProfileResponseShouldMapAllProfileFields() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed");
        user.setDisplayName("Alice Dupont");

        ProfileResponse response = profileMapper.toProfileResponse(user);

        assertThat(response.user().id()).isEqualTo(userId);
        assertThat(response.user().displayName()).isEqualTo("Alice Dupont");
        assertThat(response.user().email()).isEqualTo("alice@example.com");
        assertThat(response.user().createdAt()).isEqualTo(user.getCreatedAt());
        assertThat(response.user().updatedAt()).isEqualTo(user.getUpdatedAt());
    }

    @Test
    void toProfileExportResponseShouldMapExportedAtProfileAndProjects() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed");
        Instant exportedAt = Instant.parse("2026-11-26T16:00:00Z");

        ProfileExportResponse response = profileMapper.toProfileExportResponse(user, exportedAt, List.of());

        assertThat(response.exportedAt()).isEqualTo(exportedAt);
        assertThat(response.profile().id()).isEqualTo(userId);
        assertThat(response.profile().email()).isEqualTo("alice@example.com");
        assertThat(response.profile().displayName()).isNull();
        assertThat(response.projects()).isEmpty();
    }
}
