package com.kanban.kanban_api.mapper;

import com.kanban.kanban_api.model.dto.ColumnResponse;
import com.kanban.kanban_api.model.dto.ProjectDetailsResponse;
import com.kanban.kanban_api.model.dto.ProjectMemberResponse;
import com.kanban.kanban_api.model.dto.ProjectSummaryResponse;
import com.kanban.kanban_api.model.dto.TaskResponse;
import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Project;
import com.kanban.kanban_api.model.entity.ProjectMember;
import com.kanban.kanban_api.model.entity.Task;
import com.kanban.kanban_api.model.entity.User;
import com.kanban.kanban_api.model.enums.ProjectRole;
import com.kanban.kanban_api.model.enums.TaskPriority;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ProjectMapperTest {

    private final ProjectMapper projectMapper = new ProjectMapper(new TaskMapper());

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
        assertThat(summary.currentUserRole()).isEqualTo(ProjectRole.OWNER);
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
        assertThat(details.currentUserRole()).isEqualTo(ProjectRole.EDITOR);
        assertThat(details.columns()).hasSize(2);
        assertThat(details.columns().get(0).tasks()).hasSize(1);
        assertThat(details.columns().get(0).tasks().getFirst().id()).isEqualTo(taskId);
        assertThat(details.columns().get(0).tasks().getFirst().priority()).isEqualTo(TaskPriority.URGENT);
        assertThat(details.columns().get(0).tasks().getFirst().assignedTo()).isEqualTo(editorId);
        assertThat(details.columns().get(1).tasks()).isEmpty();
        assertThat(details.members()).hasSize(2);
        assertThat(details.members().get(0).id()).isEqualTo(ownerId);
        assertThat(details.members().get(0).role()).isEqualTo(ProjectRole.OWNER);
        assertThat(details.members().get(0).displayName()).isEqualTo("Owner Name");
        assertThat(details.members().get(1).id()).isEqualTo(editorId);
        assertThat(details.members().get(1).role()).isEqualTo(ProjectRole.EDITOR);
    }

    @Test
    void responseRecordsShouldDefensivelyCopyAndNormalizeNullLists() {
        UUID projectId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        UUID colId = UUID.randomUUID();
        Instant now = Instant.parse("2026-11-27T12:00:00Z");

        ColumnResponse nullTasksColumn = new ColumnResponse(colId, projectId, "To Do", 0, now, null);
        assertThat(nullTasksColumn.tasks()).isEmpty();

        List<TaskResponse> mutableTasks = new ArrayList<>();
        mutableTasks.add(new TaskResponse(UUID.randomUUID(), colId, projectId, "Task", null, TaskPriority.MEDIUM, null, null, now, now));
        ColumnResponse copiedColumn = new ColumnResponse(colId, projectId, "To Do", 0, now, mutableTasks);
        mutableTasks.clear();
        assertThat(copiedColumn.tasks()).hasSize(1);
        assertThatThrownBy(() -> copiedColumn.tasks().clear())
                .isInstanceOf(UnsupportedOperationException.class);

        ProjectDetailsResponse nullListsProject = new ProjectDetailsResponse(
                projectId, "Board", null, ownerId, now, now, ProjectRole.OWNER, null, null
        );
        assertThat(nullListsProject.columns()).isEmpty();
        assertThat(nullListsProject.members()).isEmpty();

        List<ColumnResponse> mutableColumns = new ArrayList<>(List.of(copiedColumn));
        List<ProjectMemberResponse> mutableMembers = new ArrayList<>(List.of(
                new ProjectMemberResponse(ownerId, "owner@example.com", "Owner", ProjectRole.OWNER, now)
        ));
        ProjectDetailsResponse copiedProject = new ProjectDetailsResponse(
                projectId, "Board", null, ownerId, now, now, ProjectRole.OWNER, mutableColumns, mutableMembers
        );
        mutableColumns.clear();
        mutableMembers.clear();
        assertThat(copiedProject.columns()).hasSize(1);
        assertThat(copiedProject.members()).hasSize(1);
        assertThatThrownBy(() -> copiedProject.columns().clear())
                .isInstanceOf(UnsupportedOperationException.class);
        assertThatThrownBy(() -> copiedProject.members().clear())
                .isInstanceOf(UnsupportedOperationException.class);
    }
}
