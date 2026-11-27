package com.kanban.kanban_api.mapper;

import com.kanban.kanban_api.model.dto.ProfileExportResponse;
import com.kanban.kanban_api.model.dto.ProfileResponse;
import com.kanban.kanban_api.model.dto.ProjectDetailsResponse;
import com.kanban.kanban_api.model.entity.User;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;

@Component
public class ProfileMapper {

    public ProfileResponse toProfileResponse(User user) {
        return new ProfileResponse(toUserProfile(user));
    }

    public ProfileResponse.UserProfile toUserProfile(User user) {
        return new ProfileResponse.UserProfile(
                user.getId(),
                user.getDisplayName(),
                user.getEmail(),
                user.getCreatedAt(),
                user.getUpdatedAt()
        );
    }

    public ProfileExportResponse toProfileExportResponse(
            User user,
            Instant exportedAt,
            List<ProjectDetailsResponse> projects
    ) {
        return new ProfileExportResponse(
                exportedAt,
                toUserProfile(user),
                projects
        );
    }
}
