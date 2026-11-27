package com.kanban.kanban_api.controller;

import com.kanban.kanban_api.model.dto.ColumnSummaryResponse;
import com.kanban.kanban_api.model.dto.CreateColumnRequest;
import com.kanban.kanban_api.model.dto.DeleteColumnRequest;
import com.kanban.kanban_api.model.dto.RenameColumnRequest;
import com.kanban.kanban_api.model.dto.ReorderColumnsRequest;
import com.kanban.kanban_api.service.ColumnService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
@Tag(name = "Columns", description = "Kanban column management")
public class ColumnController {

    private final ColumnService columnService;

    public ColumnController(ColumnService columnService) {
        this.columnService = columnService;
    }

    @PostMapping("/projects/{projectId}/columns")
    @Operation(summary = "Create a column in a project")
    public ResponseEntity<ColumnSummaryResponse> createColumn(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID projectId,
            @Valid @RequestBody CreateColumnRequest request
    ) {
        ColumnSummaryResponse created = columnService.createColumn(userId, projectId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PatchMapping("/columns/{id}")
    @Operation(summary = "Rename a column")
    public ResponseEntity<ColumnSummaryResponse> renameColumn(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id,
            @Valid @RequestBody RenameColumnRequest request
    ) {
        return ResponseEntity.ok(columnService.renameColumn(userId, id, request));
    }

    @PatchMapping("/projects/{projectId}/columns/reorder")
    @Operation(summary = "Reorder columns in a project")
    public ResponseEntity<List<ColumnSummaryResponse>> reorderColumns(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID projectId,
            @Valid @RequestBody ReorderColumnsRequest request
    ) {
        return ResponseEntity.ok(columnService.reorderColumns(userId, projectId, request));
    }

    @DeleteMapping("/columns/{id}")
    @Operation(summary = "Delete a column")
    public ResponseEntity<Void> deleteColumn(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id,
            @Parameter(description = "Optional target column UUID to move existing tasks to")
            @RequestParam(required = false) String moveToColumnId,
            @Parameter(description = "Delete tasks along with the column when true")
            @RequestParam(required = false) Boolean cascade,
            @RequestBody(required = false) DeleteColumnRequest body
    ) {
        String effectiveMoveToColumnId = (moveToColumnId != null && !moveToColumnId.isEmpty())
                ? moveToColumnId
                : (body != null ? body.moveToColumnId() : null);
        boolean effectiveCascade = Boolean.TRUE.equals(cascade)
                || (body != null && Boolean.TRUE.equals(body.cascade()));

        columnService.deleteColumn(userId, id, effectiveMoveToColumnId, effectiveCascade);
        return ResponseEntity.noContent().build();
    }
}
