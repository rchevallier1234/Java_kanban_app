const db = require('../db');
const { KanbanRepository } = require('../db/kanban');

function getKanbanRepo() {
    return new KanbanRepository(db.getPool());
}

async function createColumn(userId, projectId, { name, order_index }, repo = getKanbanRepo()) {
    if (!projectId || typeof projectId !== 'string') {
        const error = new Error('Project ID is required');
        error.code = 'INVALID_PROJECT_ID';
        throw error;
    }

    const project = await repo.getProject(projectId);
    if (!project || project.owner_id !== userId) {
        const error = new Error('Project not found');
        error.code = 'PROJECT_NOT_FOUND';
        throw error;
    }

    if (!name || typeof name !== 'string' || name.trim() === '') {
        const error = new Error('Column name is required and must be non-empty');
        error.code = 'INVALID_NAME';
        throw error;
    }

    let computedOrderIndex = 0;
    if (order_index !== undefined && order_index !== null) {
        if (!Number.isInteger(order_index) || order_index < 0) {
            const error = new Error('Order index must be a non-negative integer');
            error.code = 'INVALID_ORDER_INDEX';
            throw error;
        }
        computedOrderIndex = order_index;
    } else {
        const existingColumns = await repo.getColumnsByProject(projectId);
        if (existingColumns && existingColumns.length > 0) {
            const maxOrder = Math.max(...existingColumns.map(c => c.order_index ?? 0));
            computedOrderIndex = maxOrder + 1;
        }
    }

    const column = await repo.createColumn({
        project_id: projectId,
        name: name.trim(),
        order_index: computedOrderIndex,
    });

    return column;
}

async function updateColumn(userId, columnId, { name }, repo = getKanbanRepo()) {
    if (!columnId || typeof columnId !== 'string') {
        const error = new Error('Column ID is required');
        error.code = 'INVALID_COLUMN_ID';
        throw error;
    }

    const column = await repo.getColumn(columnId);
    if (!column) {
        const error = new Error('Column not found');
        error.code = 'COLUMN_NOT_FOUND';
        throw error;
    }

    const project = await repo.getProject(column.project_id);
    if (!project || project.owner_id !== userId) {
        const error = new Error('Column not found');
        error.code = 'COLUMN_NOT_FOUND';
        throw error;
    }

    if (!name || typeof name !== 'string' || name.trim() === '') {
        const error = new Error('Column name is required and must be non-empty');
        error.code = 'INVALID_NAME';
        throw error;
    }

    const updatedColumn = await repo.updateColumn(columnId, {
        name: name.trim(),
    });

    return updatedColumn;
}

async function reorderColumns(userId, projectId, columns, repo = getKanbanRepo()) {
    if (!projectId || typeof projectId !== 'string') {
        const error = new Error('Project ID is required');
        error.code = 'INVALID_PROJECT_ID';
        throw error;
    }

    const project = await repo.getProject(projectId);
    if (!project || project.owner_id !== userId) {
        const error = new Error('Project not found');
        error.code = 'PROJECT_NOT_FOUND';
        throw error;
    }

    if (!Array.isArray(columns) || columns.length === 0) {
        const error = new Error('Columns array is required and must not be empty');
        error.code = 'INVALID_COLUMNS_ARRAY';
        throw error;
    }

    const existingColumns = await repo.getColumnsByProject(projectId);
    const existingColumnMap = new Map(existingColumns.map(c => [c.id, c]));

    const updates = [];
    const seenIds = new Set();

    for (let idx = 0; idx < columns.length; idx++) {
        const item = columns[idx];
        const colId = typeof item === 'string' ? item : item?.id;
        const rawOrder = typeof item === 'object' && item !== null && item.order_index !== undefined
            ? item.order_index
            : idx;

        if (!colId || typeof colId !== 'string') {
            const error = new Error('Each column item must have a valid string id');
            error.code = 'INVALID_COLUMN_ID';
            throw error;
        }

        if (seenIds.has(colId)) {
            const error = new Error('Duplicate column ID in reorder list');
            error.code = 'DUPLICATE_COLUMN_ID';
            throw error;
        }
        seenIds.add(colId);

        if (!existingColumnMap.has(colId)) {
            const error = new Error('Column does not belong to this project');
            error.code = 'COLUMN_NOT_IN_PROJECT';
            throw error;
        }

        if (!Number.isInteger(rawOrder) || rawOrder < 0) {
            const error = new Error('Column order_index must be a non-negative integer');
            error.code = 'INVALID_ORDER_INDEX';
            throw error;
        }

        updates.push({ id: colId, order_index: rawOrder });
    }

    const reordered = await repo.reorderColumns(projectId, updates);
    return reordered;
}

async function deleteColumn(userId, columnId, { moveToColumnId = null, cascade = false } = {}, repo = getKanbanRepo()) {
    if (!columnId || typeof columnId !== 'string') {
        const error = new Error('Column ID is required');
        error.code = 'INVALID_COLUMN_ID';
        throw error;
    }

    const column = await repo.getColumn(columnId);
    if (!column) {
        const error = new Error('Column not found');
        error.code = 'COLUMN_NOT_FOUND';
        throw error;
    }

    const project = await repo.getProject(column.project_id);
    if (!project || project.owner_id !== userId) {
        const error = new Error('Column not found');
        error.code = 'COLUMN_NOT_FOUND';
        throw error;
    }
    
    const siblingColumns =
        await repo.getColumnsByProject(
            project.id,
        );

    if (siblingColumns.length <= 1) {
        const error = new Error(
            'Project must keep at least one column',
        );

        error.code = 'LAST_COLUMN';
        throw error;
    }

    const tasksInColumn = await repo.getTasksByColumn(columnId);

    if (tasksInColumn && tasksInColumn.length > 0) {
        if (moveToColumnId) {
            if (typeof moveToColumnId !== 'string') {
                const error = new Error('Target moveToColumnId must be a valid string');
                error.code = 'INVALID_TARGET_COLUMN';
                throw error;
            }

            if (moveToColumnId === columnId) {
                const error = new Error('Target column must be different from the column being deleted');
                error.code = 'SAME_TARGET_COLUMN';
                throw error;
            }

            const targetColumn = await repo.getColumn(moveToColumnId);
            if (!targetColumn || targetColumn.project_id !== column.project_id) {
                const error = new Error('Target column not found in this project');
                error.code = 'TARGET_COLUMN_NOT_IN_PROJECT';
                throw error;
            }

            await repo.moveTasksToColumn(columnId, moveToColumnId);
        } else if (!cascade) {
            const error = new Error('Cannot delete non-empty column without specifying moveToColumnId or cascade');
            error.code = 'COLUMN_NOT_EMPTY';
            throw error;
        }
    }

    await repo.deleteColumn(columnId);
    return true;
}

module.exports = {
    createColumn,
    updateColumn,
    reorderColumns,
    deleteColumn,
    getKanbanRepo,
};
