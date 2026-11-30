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
import com.kanban.kanban_api.repository.BoardColumnRepository;
import com.kanban.kanban_api.repository.ProjectRepository;
import com.kanban.kanban_api.repository.TaskRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class ColumnService {

    private static final Logger log = LoggerFactory.getLogger(ColumnService.class);

    private final BoardColumnRepository boardColumnRepository;
    private final ProjectRepository projectRepository;
    private final TaskRepository taskRepository;
    private final ColumnMapper columnMapper;
    private final EventPublisher eventPublisher;

    public ColumnService(
            BoardColumnRepository boardColumnRepository,
            ProjectRepository projectRepository,
            TaskRepository taskRepository,
            ColumnMapper columnMapper,
            EventPublisher eventPublisher
    ) {
        this.boardColumnRepository = boardColumnRepository;
        this.projectRepository = projectRepository;
        this.taskRepository = taskRepository;
        this.columnMapper = columnMapper;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public ColumnSummaryResponse createColumn(UUID userId, UUID projectId, CreateColumnRequest request) {
        String name = validateName(request != null ? request.name() : null);
        Integer requestedOrderIndex = request.orderIndex();
        if (requestedOrderIndex != null && requestedOrderIndex < 0) {
            throw new InvalidColumnException("Order index must be a non-negative integer");
        }

        Project project = projectRepository.findByIdAccessibleByUserId(projectId, userId)
                .orElseThrow(ProjectNotFoundException::new);

        int orderIndex = requestedOrderIndex != null
                ? requestedOrderIndex
                : boardColumnRepository.findMaxOrderIndexByProjectId(projectId)
                        .map(max -> max + 1)
                        .orElse(0);

        BoardColumn savedColumn = boardColumnRepository.saveAndFlush(new BoardColumn(project, name, orderIndex));
        ColumnSummaryResponse response = columnMapper.toSummaryResponse(savedColumn, projectId);
        log.info("Column created: columnId={}, projectId={}, userId={}", savedColumn.getId(), projectId, userId);
        eventPublisher.publishColumnCreated(response, userId);
        return response;
    }

    @Transactional
    public ColumnSummaryResponse renameColumn(UUID userId, UUID columnId, RenameColumnRequest request) {
        String name = validateName(request != null ? request.name() : null);

        BoardColumn column = boardColumnRepository.findByIdAccessibleByUserId(columnId, userId)
                .orElseThrow(ColumnNotFoundException::new);

        column.setName(name);
        BoardColumn updatedColumn = boardColumnRepository.saveAndFlush(column);
        ColumnSummaryResponse response = columnMapper.toSummaryResponse(updatedColumn);
        log.info("Column renamed: columnId={}, userId={}", columnId, userId);
        eventPublisher.publishColumnRenamed(response, userId);
        return response;
    }

    @Transactional
    public List<ColumnSummaryResponse> reorderColumns(UUID userId, UUID projectId, ReorderColumnsRequest request) {
        List<ColumnOrderItem> items = extractOrderItems(request);

        projectRepository.findByIdAccessibleByUserId(projectId, userId)
                .orElseThrow(ProjectNotFoundException::new);

        List<BoardColumn> existingColumns = boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId);
        Map<UUID, BoardColumn> existingById = existingColumns.stream()
                .collect(Collectors.toMap(BoardColumn::getId, Function.identity()));

        Set<UUID> seenIds = new HashSet<>(items.size());
        List<PendingOrderUpdate> pendingUpdates = new ArrayList<>(items.size());

        for (int idx = 0; idx < items.size(); idx++) {
            ColumnOrderItem item = items.get(idx);
            if (item == null) {
                throw new InvalidColumnException("Each column item must have a valid UUID id");
            }

            UUID columnId = parseRequiredUuid(item.id(), "Each column item must have a valid UUID id");
            if (!seenIds.add(columnId)) {
                throw new InvalidColumnException("Duplicate column ID in reorder list");
            }

            BoardColumn column = existingById.get(columnId);
            if (column == null) {
                throw new InvalidColumnException("Column does not belong to this project");
            }

            int orderIndex = item.orderIndex() != null ? item.orderIndex() : idx;
            if (orderIndex < 0) {
                throw new InvalidColumnException("Column order_index must be a non-negative integer");
            }

            pendingUpdates.add(new PendingOrderUpdate(column, orderIndex));
        }

        List<BoardColumn> updatedColumns = new ArrayList<>(pendingUpdates.size());
        for (PendingOrderUpdate update : pendingUpdates) {
            update.column().setOrderIndex(update.orderIndex());
            updatedColumns.add(update.column());
        }
        boardColumnRepository.saveAllAndFlush(updatedColumns);

        List<ColumnSummaryResponse> reordered = boardColumnRepository.findByProjectIdOrderByOrderIndexAsc(projectId)
                .stream()
                .map(column -> columnMapper.toSummaryResponse(column, projectId))
                .toList();

        log.info("Columns reordered: projectId={}, userId={}, count={}", projectId, userId, reordered.size());
        eventPublisher.publishColumnsReordered(projectId, reordered, userId);
        return reordered;
    }

    @Transactional
    public void deleteColumn(UUID userId, UUID columnId, String rawMoveToColumnId, boolean cascade) {
        BoardColumn column = boardColumnRepository.findByIdAccessibleByUserId(columnId, userId)
                .orElseThrow(ColumnNotFoundException::new);

        UUID projectId = column.getProject().getId();
        if (boardColumnRepository.countByProjectId(projectId) <= 1) {
            throw new InvalidColumnException("Project must keep at least one column");
        }

        if (taskRepository.existsByColumnId(columnId)) {
            UUID targetColumnId = parseOptionalUuid(rawMoveToColumnId, "Target moveToColumnId must be a valid UUID");
            if (targetColumnId != null) {
                if (targetColumnId.equals(columnId)) {
                    throw new InvalidColumnException("Target column must be different from the column being deleted");
                }

                BoardColumn targetColumn = boardColumnRepository.findById(targetColumnId)
                        .filter(target -> target.getProject().getId().equals(projectId))
                        .orElseThrow(() -> new InvalidColumnException("Target column not found in this project"));

                taskRepository.moveTasksToColumn(columnId, targetColumn);
            } else if (!cascade) {
                throw new ColumnNotEmptyException();
            }
        }

        boardColumnRepository.delete(column);
        boardColumnRepository.flush();
        log.info("Column deleted: columnId={}, userId={}", columnId, userId);
        eventPublisher.publishColumnDeleted(projectId, columnId, userId);
    }

    private String validateName(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            throw new InvalidColumnException("Column name is required and must be non-empty");
        }
        String trimmed = rawName.trim();
        if (trimmed.length() > BoardColumn.MAX_NAME_LENGTH) {
            throw new InvalidColumnException("Column name must not exceed 255 characters");
        }
        return trimmed;
    }

    private List<ColumnOrderItem> extractOrderItems(ReorderColumnsRequest request) {
        if (request == null) {
            throw new InvalidColumnException("Columns array is required and must not be empty");
        }

        if (request.columns() != null) {
            if (request.columns().isEmpty()) {
                throw new InvalidColumnException("Columns array is required and must not be empty");
            }
            return request.columns();
        }

        if (request.columnIds() != null) {
            if (request.columnIds().isEmpty()) {
                throw new InvalidColumnException("Columns array is required and must not be empty");
            }
            List<ColumnOrderItem> items = new ArrayList<>(request.columnIds().size());
            for (int i = 0; i < request.columnIds().size(); i++) {
                items.add(new ColumnOrderItem(request.columnIds().get(i), i));
            }
            return items;
        }

        throw new InvalidColumnException("Columns array is required and must not be empty");
    }

    private UUID parseRequiredUuid(String rawValue, String errorMessage) {
        if (rawValue == null || rawValue.isBlank()) {
            throw new InvalidColumnException(errorMessage);
        }
        try {
            return UUID.fromString(rawValue.trim());
        } catch (IllegalArgumentException ex) {
            throw new InvalidColumnException(errorMessage);
        }
    }

    private UUID parseOptionalUuid(String rawValue, String errorMessage) {
        if (rawValue == null || rawValue.isEmpty()) {
            return null;
        }
        String trimmed = rawValue.trim();
        if (trimmed.isEmpty()) {
            throw new InvalidColumnException(errorMessage);
        }
        try {
            return UUID.fromString(trimmed);
        } catch (IllegalArgumentException ex) {
            throw new InvalidColumnException(errorMessage);
        }
    }

    private record PendingOrderUpdate(BoardColumn column, int orderIndex) {}
}
