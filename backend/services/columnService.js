const db = require('../db');
const { KanbanRepository } = require('../db/kanban');

function getKanbanRepo() {
    return new KanbanRepository(db.getPool());
}

async function getColumnWithProject(columnId, repo) {
    const column = await repo.getColumn(columnId);

    if (!column) {
        return { column: null, project: null };
    }

    const project = await repo.getProject(column.project_id);

    return { column, project };
}

async function createColumn(userId, projectId, { name }, repo = getKanbanRepo()) {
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

    const existingColumns = await repo.getColumnsByProject(projectId);
    const nextOrderIndex = existingColumns.length === 0
        ? 0
        : Math.max(...existingColumns.map(c => c.order_index)) + 1;

    const column = await repo.createColumn({
        project_id: projectId,
        name: name.trim(),
        order_index: nextOrderIndex,
    });

    return column;
}

async function renameColumn(userId, columnId, name, repo = getKanbanRepo()) {
    if (!columnId || typeof columnId !== 'string') {
        const error = new Error('Column ID is required');
        error.code = 'INVALID_COLUMN_ID';
        throw error;
    }

    if (!name || typeof name !== 'string' || name.trim() === '') {
        const error = new Error('Column name is required and must be non-empty');
        error.code = 'INVALID_NAME';
        throw error;
    }

    const { column, project } = await getColumnWithProject(columnId, repo);

    if (!column || !project || project.owner_id !== userId) {
        const error = new Error('Column not found');
        error.code = 'COLUMN_NOT_FOUND';
        throw error;
    }

    const updatedColumn = await repo.updateColumn(columnId, { name: name.trim() });
    return updatedColumn;
}

async function deleteColumn(userId, columnId, repo = getKanbanRepo()) {
    if (!columnId || typeof columnId !== 'string') {
        const error = new Error('Column ID is required');
        error.code = 'INVALID_COLUMN_ID';
        throw error;
    }

    const { column, project } = await getColumnWithProject(columnId, repo);

    if (!column || !project || project.owner_id !== userId) {
        const error = new Error('Column not found');
        error.code = 'COLUMN_NOT_FOUND';
        throw error;
    }

    const tasks = await repo.getTasksByColumn(columnId);
    if (tasks.length > 0) {
        const error = new Error('Column must be empty before it can be deleted');
        error.code = 'COLUMN_NOT_EMPTY';
        throw error;
    }

    const siblingColumns = await repo.getColumnsByProject(project.id);
    if (siblingColumns.length <= 1) {
        const error = new Error('Project must keep at least one column');
        error.code = 'LAST_COLUMN';
        throw error;
    }

    await repo.deleteColumn(columnId);
    return true;
}

async function reorderColumns(userId, projectId, columnIds, repo = getKanbanRepo()) {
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

    if (!Array.isArray(columnIds) || columnIds.length === 0 || columnIds.some(id => typeof id !== 'string')) {
        const error = new Error('Column order must be a non-empty array of column IDs');
        error.code = 'INVALID_COLUMN_ORDER';
        throw error;
    }

    const existingColumns = await repo.getColumnsByProject(projectId);
    const existingIds = existingColumns.map(c => c.id).slice().sort();
    const providedIds = columnIds.slice().sort();

    const sameSet =
        existingIds.length === providedIds.length &&
        existingIds.every((id, index) => id === providedIds[index]);

    if (!sameSet) {
        const error = new Error("Column order must contain exactly the project's existing columns");
        error.code = 'COLUMN_ORDER_MISMATCH';
        throw error;
    }

    for (let i = 0; i < columnIds.length; i++) {
        await repo.updateColumnOrder(columnIds[i], i);
    }

    return repo.getColumnsByProject(projectId);
}

module.exports = {
    createColumn,
    renameColumn,
    deleteColumn,
    reorderColumns,
    getKanbanRepo,
};
