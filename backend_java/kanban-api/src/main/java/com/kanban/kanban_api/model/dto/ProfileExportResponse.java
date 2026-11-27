package com.kanban.kanban_api.model.dto;

import java.time.Instant;
import java.util.List;

public record ProfileExportResponse(
        Instant exportedAt,
        ProfileResponse.UserProfile profile,
        List<ProjectDetailsResponse> projects
) {
    public ProfileExportResponse {
        projects = projects == null ? List.of() : List.copyOf(projects);
    }
}
