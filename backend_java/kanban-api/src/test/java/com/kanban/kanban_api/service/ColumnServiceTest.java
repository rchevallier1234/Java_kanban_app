package com.kanban.kanban_api.service;

import com.kanban.kanban_api.event.EventPublisher;
import com.kanban.kanban_api.exception.ColumnNotEmptyException;
import com.kanban.kanban_api.exception.ColumnNotFoundException;
import com.kanban.kanban_api.exception.InvalidColumnException;
import com.kanban.kanban_api.exception.ProjectNotFoundException;
import com.kanban.kanban_api.mapper.ColumnMapper;
import com.kanban.kanban_api.model.dto.ColumnOrderItem;
import com.kanban.kanban_api.model.dto.ColumnSummaryResponse;
import com.kanban.kanban_api.model.dto.CreateColumnRequest;
import com.kanban.kanban_api.model.dto.RenameColumnRequest;
import com.kanban.kanban_api.model.dto.ReorderColumnsRequest;
import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Project;
import com.kanban.kanban_api.model.entity.User;
import com.kanban.kanban_api.repository.BoardColumnRepository;
import com.kanban.kanban_api.repository.ProjectRepository;
import com.kanban.kanban_api.repository.TaskRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ColumnServiceTest {

    @Mock
    private BoardColumnRepository boardColumnRepository;

    @Mock
    private ProjectRepository projectRepository;

    @Mock
    private TaskRepository taskRepository;

    @Mock
    private EventPublisher eventPublisher;

    private ColumnService columnService;

    private UUID ownerId;
    private UUID editorId;
    private UUID projectId;
    private UUID col1Id;
    private UUID col2Id;
    private Project project;
    private BoardColumn col1;
    private BoardColumn col2;

    @BeforeEach
    void setUp() {
        columnService = new ColumnService(
                boardColumnRepository,
                projectRepository,
                taskRepository,
                new ColumnMapper(),
                eventPublisher
        );

        ownerId = UUID.randomUUID();
        editorId = UUID.randomUUID();
        projectId = UUID.randomUUID();
        col1Id = UUID.randomUUID();
        col2Id = UUID.randomUUID();

        User owner = new User(ownerId, "owner@example.com", "hash");
        project = new Project(projectId, "Roadmap", "Q1 plan", owner);
        col1 = new BoardColumn(col1Id, project, "To Do", 0);
        col2 = new BoardColumn(col2Id, project, "Done", 1);
    }

    @Test
    void createColumnShouldAutoIncrementOrderIndexWhenOmitted() {
        UUID savedId = UUID.randomUUID();
        when(projectRepository.findByIdAccessibleByUserId(projectId, ownerId)).thenReturn(Optional.of(project));
        when(boardColumnRepository.findMaxOrderIndexByProjectId(projectId)).thenReturn(Optional.of(2));
        when(boardColumnRepository.saveAndFlush(any(BoardColumn.class))).thenAnswer(invocation -> {
            BoardColumn c = invocation.getArgument(0);
            return new BoardColumn(savedId, c.getProject(), c.getName(), c.getOrderIndex());
        });

        ColumnSummaryResponse result = columnService.createColumn(
                ownerId,
                projectId,
                new CreateColumnRequest("  QA Review  ", null)
        );

        assertThat(result.id()).isEqualTo(savedId);
        assertThat(result.projectId()).isEqualTo(projectId);
        assertThat(result.name()).isEqualTo("QA Review");
        assertThat(result.orderIndex()).isEqualTo(3);
        verify(eventPublisher).publishColumnCreated(result, ownerId);
    }

    @Test
    void createColumnShouldUseZeroWhenProjectHasNoColumnsAndRespectExplicitOrderIndex() {
        UUID firstSavedId = UUID.randomUUID();
        UUID explicitSavedId = UUID.randomUUID();
        when(projectRepository.findByIdAccessibleByUserId(projectId, editorId)).thenReturn(Optional.of(project));
        when(boardColumnRepository.findMaxOrderIndexByProjectId(projectId)).thenReturn(Optional.empty());
        when(boardColumnRepository.saveAndFlush(any(BoardColumn.class)))
                .thenAnswer(invocation -> {
                    BoardColumn c = invocation.getArgument(0);
                    return new BoardColumn(firstSavedId, c.getProject(), c.getName(), c.getOrderIndex());
                })
                .thenAnswer(invocation -> {
                    BoardColumn c = invocation.getArgument(0);
                    return new BoardColumn(explicitSavedId, c.getProject(), c.getName(), c.getOrderIndex());
                });

        ColumnSummaryResponse first = columnService.createColumn(
                editorId, projectId, new CreateColumnRequest("First", null)
        );
        assertThat(first.orderIndex()).isEqualTo(0);

        ColumnSummaryResponse explicit = columnService.createColumn(
                editorId, projectId, new CreateColumnRequest("Blocked", 10)
        );
        assertThat(explicit.orderIndex()).isEqualTo(10);
    }

    @Test
    void createColumnShouldValidateInputAndProjectAccess() {
        assertThatThrownBy(() -> columnService.createColumn(ownerId, projectId, new CreateColumnRequest("   ", null)))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Column name is required and must be non-empty");

        assertThatThrownBy(() -> columnService.createColumn(
                ownerId, projectId, new CreateColumnRequest("a".repeat(256), null)
        ))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Column name must not exceed 255 characters");

        assertThatThrownBy(() -> columnService.createColumn(ownerId, projectId, new CreateColumnRequest("Valid", -1)))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Order index must be a non-negative integer");

        UUID outsiderId = UUID.randomUUID();
        when(projectRepository.findByIdAccessibleByUserId(projectId, outsiderId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> columnService.createColumn(outsiderId, projectId, new CreateColumnRequest("Valid", null)))
                .isInstanceOf(ProjectNotFoundException.class)
                .hasMessage("Project not found");

        verify(boardColumnRepository, never()).saveAndFlush(any());
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void renameColumnShouldUpdateTrimmedNameWhenAccessible() {
        when(boardColumnRepository.findByIdAccessibleByUserId(col1Id, editorId)).thenReturn(Optional.of(col1));
        when(boardColumnRepository.saveAndFlush(col1)).thenReturn(col1);

        ColumnSummaryResponse result = columnService.renameColumn(
                editorId, col1Id, new RenameColumnRequest("  Backlog  ")
        );

        assertThat(result.id()).isEqualTo(col1Id);
        assertThat(result.projectId()).isEqualTo(projectId);
        assertThat(result.name()).isEqualTo("Backlog");
        assertThat(col1.getName()).isEqualTo("Backlog");
        verify(boardColumnRepository).saveAndFlush(col1);
        verify(eventPublisher).publishColumnRenamed(result, editorId);
    }

    @Test
    void renameColumnShouldValidateNameAndThrowColumnNotFoundWhenInaccessible() {
        assertThatThrownBy(() -> columnService.renameColumn(ownerId, col1Id, new RenameColumnRequest("   ")))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Column name is required and must be non-empty");

        UUID outsiderId = UUID.randomUUID();
        when(boardColumnRepository.findByIdAccessibleByUserId(col1Id, outsiderId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> columnService.renameColumn(outsiderId, col1Id, new RenameColumnRequest("New")))
                .isInstanceOf(ColumnNotFoundException.class)
                .hasMessage("Column not found");

        verify(boardColumnRepository, never()).saveAndFlush(any());
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void reorderColumnsShouldSupportColumnsItemsAndColumnIds() {
        when(projectRepository.findByIdAccessibleByUserId(projectId, ownerId)).thenReturn(Optional.of(project));
        when(boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId))
                .thenReturn(List.of(col1, col2))
                .thenReturn(List.of(col2, col1));

        ReorderColumnsRequest request = new ReorderColumnsRequest(
                List.of(new ColumnOrderItem(col2Id.toString(), 0), new ColumnOrderItem(col1Id.toString(), 1)),
                null
        );

        List<ColumnSummaryResponse> result = columnService.reorderColumns(ownerId, projectId, request);

        assertThat(col2.getOrderIndex()).isEqualTo(0);
        assertThat(col1.getOrderIndex()).isEqualTo(1);
        assertThat(result).extracting(ColumnSummaryResponse::id).containsExactly(col2Id, col1Id);
        verify(boardColumnRepository).saveAllAndFlush(any());
        verify(eventPublisher).publishColumnsReordered(projectId, result, ownerId);

        when(boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId))
                .thenReturn(List.of(col2, col1))
                .thenReturn(List.of(col1, col2));

        List<ColumnSummaryResponse> byIdsResult = columnService.reorderColumns(
                ownerId,
                projectId,
                new ReorderColumnsRequest(null, List.of(col1Id.toString(), col2Id.toString()))
        );

        assertThat(col1.getOrderIndex()).isEqualTo(0);
        assertThat(col2.getOrderIndex()).isEqualTo(1);
        assertThat(byIdsResult).extracting(ColumnSummaryResponse::id).containsExactly(col1Id, col2Id);
        verify(eventPublisher).publishColumnsReordered(projectId, byIdsResult, ownerId);
    }

    @Test
    void reorderColumnsShouldRejectInvalidPayloadsDuplicatesForeignColumnsAndInaccessibleProject() {
        assertThatThrownBy(() -> columnService.reorderColumns(ownerId, projectId, new ReorderColumnsRequest(List.of(), null)))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Columns array is required and must not be empty");

        assertThatThrownBy(() -> columnService.reorderColumns(ownerId, projectId, new ReorderColumnsRequest(null, null)))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Columns array is required and must not be empty");

        UUID outsiderId = UUID.randomUUID();
        when(projectRepository.findByIdAccessibleByUserId(projectId, outsiderId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> columnService.reorderColumns(
                outsiderId, projectId, new ReorderColumnsRequest(null, List.of(col1Id.toString()))
        ))
                .isInstanceOf(ProjectNotFoundException.class)
                .hasMessage("Project not found");

        when(projectRepository.findByIdAccessibleByUserId(projectId, ownerId)).thenReturn(Optional.of(project));
        when(boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId)).thenReturn(List.of(col1, col2));

        assertThatThrownBy(() -> columnService.reorderColumns(
                ownerId, projectId, new ReorderColumnsRequest(null, List.of("not-a-uuid"))
        ))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Each column item must have a valid UUID id");

        assertThatThrownBy(() -> columnService.reorderColumns(
                ownerId, projectId, new ReorderColumnsRequest(null, List.of(col1Id.toString(), col1Id.toString()))
        ))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Duplicate column ID in reorder list");

        assertThatThrownBy(() -> columnService.reorderColumns(
                ownerId, projectId, new ReorderColumnsRequest(null, List.of(col1Id.toString(), UUID.randomUUID().toString()))
        ))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Column does not belong to this project");

        assertThatThrownBy(() -> columnService.reorderColumns(
                ownerId,
                projectId,
                new ReorderColumnsRequest(List.of(new ColumnOrderItem(col1Id.toString(), -1)), null)
        ))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Column order_index must be a non-negative integer");

        verify(boardColumnRepository, never()).saveAllAndFlush(any());
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void deleteColumnShouldDeleteEmptyColumn() {
        when(boardColumnRepository.findByIdAccessibleByUserId(col1Id, editorId)).thenReturn(Optional.of(col1));
        when(boardColumnRepository.countByProjectId(projectId)).thenReturn(2L);
        when(taskRepository.existsByColumnId(col1Id)).thenReturn(false);

        columnService.deleteColumn(editorId, col1Id, null, false);

        verify(taskRepository, never()).moveTasksToColumn(any(), any());
        verify(boardColumnRepository).delete(col1);
        verify(boardColumnRepository).flush();
        verify(eventPublisher).publishColumnDeleted(projectId, col1Id, editorId);
    }

    @Test
    void deleteColumnShouldMoveTasksWhenTargetColumnProvided() {
        when(boardColumnRepository.findByIdAccessibleByUserId(col1Id, ownerId)).thenReturn(Optional.of(col1));
        when(boardColumnRepository.countByProjectId(projectId)).thenReturn(2L);
        when(taskRepository.existsByColumnId(col1Id)).thenReturn(true);
        when(boardColumnRepository.findById(col2Id)).thenReturn(Optional.of(col2));

        columnService.deleteColumn(ownerId, col1Id, col2Id.toString(), false);

        ArgumentCaptor<BoardColumn> targetCaptor = ArgumentCaptor.forClass(BoardColumn.class);
        verify(taskRepository).moveTasksToColumn(org.mockito.ArgumentMatchers.eq(col1Id), targetCaptor.capture());
        assertThat(targetCaptor.getValue()).isSameAs(col2);
        verify(boardColumnRepository).delete(col1);
        verify(boardColumnRepository).flush();
        verify(eventPublisher).publishColumnDeleted(projectId, col1Id, ownerId);
    }

    @Test
    void deleteColumnShouldAllowCascadeDeleteWhenNonEmpty() {
        when(boardColumnRepository.findByIdAccessibleByUserId(col1Id, ownerId)).thenReturn(Optional.of(col1));
        when(boardColumnRepository.countByProjectId(projectId)).thenReturn(2L);
        when(taskRepository.existsByColumnId(col1Id)).thenReturn(true);

        columnService.deleteColumn(ownerId, col1Id, null, true);

        verify(taskRepository, never()).moveTasksToColumn(any(), any());
        verify(boardColumnRepository).delete(col1);
        verify(boardColumnRepository).flush();
        verify(eventPublisher).publishColumnDeleted(projectId, col1Id, ownerId);
    }

    @Test
    void deleteColumnShouldEnforceAccessLastColumnNonEmptyAndTargetRules() {
        UUID outsiderId = UUID.randomUUID();
        when(boardColumnRepository.findByIdAccessibleByUserId(col1Id, outsiderId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> columnService.deleteColumn(outsiderId, col1Id, null, false))
                .isInstanceOf(ColumnNotFoundException.class)
                .hasMessage("Column not found");

        when(boardColumnRepository.findByIdAccessibleByUserId(col1Id, ownerId)).thenReturn(Optional.of(col1));
        when(boardColumnRepository.countByProjectId(projectId)).thenReturn(1L);
        assertThatThrownBy(() -> columnService.deleteColumn(ownerId, col1Id, null, false))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Project must keep at least one column");

        when(boardColumnRepository.countByProjectId(projectId)).thenReturn(2L);
        when(taskRepository.existsByColumnId(col1Id)).thenReturn(true);
        assertThatThrownBy(() -> columnService.deleteColumn(ownerId, col1Id, null, false))
                .isInstanceOf(ColumnNotEmptyException.class)
                .hasMessage("Cannot delete non-empty column without specifying moveToColumnId or cascade");

        assertThatThrownBy(() -> columnService.deleteColumn(ownerId, col1Id, "not-a-uuid", false))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Target moveToColumnId must be a valid UUID");

        assertThatThrownBy(() -> columnService.deleteColumn(ownerId, col1Id, col1Id.toString(), false))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Target column must be different from the column being deleted");

        Project otherProject = new Project(UUID.randomUUID(), "Other", null, new User(UUID.randomUUID(), "o@e.com", "h"));
        UUID foreignColId = UUID.randomUUID();
        BoardColumn foreignCol = new BoardColumn(foreignColId, otherProject, "Foreign", 0);
        when(boardColumnRepository.findById(foreignColId)).thenReturn(Optional.of(foreignCol));
        assertThatThrownBy(() -> columnService.deleteColumn(ownerId, col1Id, foreignColId.toString(), false))
                .isInstanceOf(InvalidColumnException.class)
                .hasMessage("Target column not found in this project");

        verify(boardColumnRepository, never()).delete(any());
        verify(boardColumnRepository, never()).flush();
        verifyNoInteractions(eventPublisher);
    }
}
