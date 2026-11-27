package com.kanban.kanban_api.mapper;

import com.kanban.kanban_api.model.dto.ColumnSummaryResponse;
import com.kanban.kanban_api.model.entity.BoardColumn;
import org.springframework.stereotype.Component;

import java.util.UUID;

@Component
public class ColumnMapper {

    public ColumnSummaryResponse toSummaryResponse(BoardColumn column) {
        return toSummaryResponse(column, column.getProject().getId());
    }

    public ColumnSummaryResponse toSummaryResponse(BoardColumn column, UUID projectId) {
        return new ColumnSummaryResponse(
                column.getId(),
                projectId,
                column.getName(),
                column.getOrderIndex(),
                column.getCreatedAt()
        );
    }
}
