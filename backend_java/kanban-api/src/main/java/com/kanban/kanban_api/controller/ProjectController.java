package com.kanban.kanban_api.controller;

import com.kanban.kanban_api.model.dto.CreateProjectRequest;
import com.kanban.kanban_api.model.dto.ProjectDetailsResponse;
import com.kanban.kanban_api.model.dto.ProjectSummaryResponse;
import com.kanban.kanban_api.service.ProjectService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/projects")
@Tag(name = "Projects", description = "Kanban project management")
public class ProjectController {

    private final ProjectService projectService;

    public ProjectController(ProjectService projectService) {
        this.projectService = projectService;
    }

    @PostMapping
    @Operation(summary = "Create a project")
    public ResponseEntity<ProjectSummaryResponse> createProject(
            @AuthenticationPrincipal UUID userId,
            @Valid @RequestBody CreateProjectRequest request
    ) {
        ProjectSummaryResponse created = projectService.createProject(userId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping
    @Operation(summary = "List projects accessible to the authenticated user")
    public ResponseEntity<List<ProjectSummaryResponse>> getProjects(@AuthenticationPrincipal UUID userId) {
        return ResponseEntity.ok(projectService.getProjects(userId));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get a project with its columns, tasks and members")
    public ResponseEntity<ProjectDetailsResponse> getProjectById(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id,
            @Parameter(description = "Optional task priority filter (LOW, MEDIUM, HIGH, URGENT)")
            @RequestParam(required = false) String priority,
            @Parameter(description = "Optional task due date filter (ISO date or timestamp)")
            @RequestParam(name = "due_date", required = false) String dueDate,
            @Parameter(hidden = true)
            @RequestParam(name = "dueDate", required = false) String dueDateCamel
    ) {
        String effectiveDueDate = (dueDate != null && !dueDate.isBlank()) ? dueDate : dueDateCamel;
        return ResponseEntity.ok(projectService.getProjectById(userId, id, priority, effectiveDueDate));
    }
}
