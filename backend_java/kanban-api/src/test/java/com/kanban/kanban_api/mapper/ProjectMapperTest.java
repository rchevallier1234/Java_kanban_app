package com.kanban.kanban_api.mapper;

import com.kanban.kanban_api.model.dto.ProjectDetailsResponse;
import com.kanban.kanban_api.model.dto.ProjectSummaryResponse;
import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Project;
import com.kanban.kanban_api.model.entity.ProjectMember;
import com.kanban.kanban_api.model.entity.ProjectRole;
import com.kanban.kanban_api.model.entity.Task;
import com.kanban.kanban_api.model.entity.TaskPriority;
import com.kanban.kanban_api.model.entity.User;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class ProjectMapperTest {

    private final ProjectMapper projectMapper = new ProjectMapper();

    @Test
    void toSummaryResponseShouldMapAllFieldsAndRole() {
        UUID ownerId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        User owner = new User(ownerId, "owner@example.com", "hash");
        Project project = new Project(projectId, "Roadmap", "Q1 plan", owner);

        ProjectSummaryResponse summary = projectMapper.toSummaryResponse(project, ProjectRole.OWNER);

        assertThat(summary.id()).isEqualTo(projectId);
        assertThat(summary.name()).isEqualTo("Roadmap");
        assertThat(summary.description()).isEqualTo("Q1 plan");
        assertThat(summary.ownerId()).isEqualTo(ownerId);
        assertThat(summary.currentUserRole()).isEqualTo("OWNER");
    }

    @Test
    void toDetailsResponseShouldGroupTasksByColumnAndIncludeOwnerAndMembers() {
        UUID ownerId = UUID.randomUUID();
        UUID editorId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID col1Id = UUID.randomUUID();
        UUID col2Id = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        Instant dueDate = Instant.parse("2026-12-25T23:59:59Z");

        User owner = new User(ownerId, "owner@example.com", "hash");
        owner.setDisplayName("Owner Name");
        User editor = new User(editorId, "editor@example.com", "hash");
        editor.setDisplayName("Editor Name");

        Project project = new Project(projectId, "Sprint Board", null, owner);
        BoardColumn todoCol = new BoardColumn(col1Id, project, "To Do", 0);
        BoardColumn doneCol = new BoardColumn(col2Id, project, "Done", 1);
        Task task = new Task(taskId, todoCol, project, "Write tests", "Details", TaskPriority.URGENT, dueDate, editor);
        ProjectMember member = new ProjectMember(project, editor, ProjectRole.EDITOR);

        ProjectDetailsResponse details = projectMapper.toDetailsResponse(
                project,
                ProjectRole.EDITOR,
                List.of(todoCol, doneCol),
                List.of(task),
                List.of(member)
        );

        assertThat(details.id()).isEqualTo(projectId);
        assertThat(details.currentUserRole()).isEqualTo("EDITOR");
        assertThat(details.columns()).hasSize(2);
        assertThat(details.columns().get(0).tasks()).hasSize(1);
        assertThat(details.columns().get(0).tasks().getFirst().id()).isEqualTo(taskId);
        assertThat(details.columns().get(0).tasks().getFirst().assignedTo()).isEqualTo(editorId);
        assertThat(details.columns().get(1).tasks()).isEmpty();
        assertThat(details.tasks()).hasSize(1);
        assertThat(details.members()).hasSize(2);
        assertThat(details.members().get(0).id()).isEqualTo(ownerId);
        assertThat(details.members().get(0).role()).isEqualTo("OWNER");
        assertThat(details.members().get(0).displayName()).isEqualTo("Owner Name");
        assertThat(details.members().get(1).id()).isEqualTo(editorId);
        assertThat(details.members().get(1).role()).isEqualTo("EDITOR");
    }
}
