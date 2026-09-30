const db = require('../db');
const { KanbanRepository } = require('../db/kanban');

function getKanbanRepo() {
    return new KanbanRepository(db.getPool());
}

const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

function validatePriority(priority) {
    if (priority === undefined || priority === null) {
        return 'MEDIUM';
    }
    if (typeof priority !== 'string' || !VALID_PRIORITIES.includes(priority.toUpperCase())) {
        const error = new Error(`Priority must be one of: ${VALID_PRIORITIES.join(', ')}`);
        error.code = 'INVALID_PRIORITY';
        throw error;
    }
    return priority.toUpperCase();
}

function validateDueDate(dueDate) {
    if (dueDate === undefined || dueDate === null || dueDate === '') {
        return null;
    }
    if (typeof dueDate !== 'string') {
        const error = new Error('Due date must be a valid ISO date string');
        error.code = 'INVALID_DUE_DATE';
        throw error;
    }

    const parsed = new Date(dueDate);
    if (isNaN(parsed.getTime())) {
        const error = new Error('Due date must be a valid ISO date string');
        error.code = 'INVALID_DUE_DATE';
        throw error;
    }


    const now = new Date();
    if (parsed.getTime() < now.getTime()) {
        const error = new Error('Due date cannot be in the past');
        error.code = 'PAST_DUE_DATE';
        throw error;
    }

    return parsed.toISOString();
}

async function validateAssignee(
    assignedTo,
    projectId,
    repo,
) {
    if (
        assignedTo === undefined ||
        assignedTo === null ||
        assignedTo === ''
    ) {
        return null;
    }

    if (
        typeof assignedTo !== 'string' ||
        assignedTo.trim() === ''
    ) {
        const error = new Error(
            'Assigned user ID must be a valid string',
        );

        error.code = 'INVALID_ASSIGNEE';
        throw error;
    }

    const normalizedUserId =
        assignedTo.trim();

    const user = await repo.getUser(
        normalizedUserId,
    );

    if (!user) {
        const error = new Error(
            'Assigned user not found',
        );

        error.code = 'USER_NOT_FOUND';
        throw error;
    }

    const accessibleProject =
        await repo.getProjectForUser(
            projectId,
            normalizedUserId,
        );

    if (!accessibleProject) {
        const error = new Error(
            'Assigned user is not a member of this project',
        );

        error.code =
            'ASSIGNEE_NOT_PROJECT_MEMBER';

        throw error;
    }

    return normalizedUserId;
}

async function createTask(
    userId,
    projectId,
    { title, description = null, columnId = null, priority = 'MEDIUM', dueDate = null, due_date = null, assignedTo = null, assigned_to = null },
    repo = getKanbanRepo(),
) {
    if (!projectId || typeof projectId !== 'string') {
        const error = new Error('Project ID is required');
        error.code = 'INVALID_PROJECT_ID';
        throw error;
    }

    const project = await repo.getProjectForUser(projectId,userId,);

    if (!project) {
        const error = new Error('Project not found');
        error.code = 'PROJECT_NOT_FOUND';
        throw error;
    }

    if (!title || typeof title !== 'string' || title.trim() === '') {
        const error = new Error('Task title is required and must be non-empty');
        error.code = 'INVALID_TITLE';
        throw error;
    }

    if (description !== null && description !== undefined && typeof description !== 'string') {
        const error = new Error('Task description must be a string if provided');
        error.code = 'INVALID_DESCRIPTION';
        throw error;
    }

    const finalPriority = validatePriority(priority);
    const rawDueDate = dueDate !== null && dueDate !== undefined ? dueDate : due_date;
    const finalDueDate = validateDueDate(rawDueDate);
    const rawAssignedTo = assignedTo !== null && assignedTo !== undefined ? assignedTo : assigned_to;
    const finalAssignedTo = await validateAssignee( rawAssignedTo, projectId, repo);

    const columns = await repo.getColumnsByProject(projectId);
    if (!columns || columns.length === 0) {
        const error = new Error('Project has no columns to attach task to');
        error.code = 'NO_COLUMNS_IN_PROJECT';
        throw error;
    }

    let targetColumnId = columnId;

    if (!targetColumnId) {
        // Default to the first column (sorted by order_index ASC)
        targetColumnId = columns[0].id;
    } else {
        if (typeof targetColumnId !== 'string') {
            const error = new Error('Column ID must be a valid string');
            error.code = 'INVALID_COLUMN_ID';
            throw error;
        }

        const columnBelongsToProject = columns.some(c => c.id === targetColumnId);
        if (!columnBelongsToProject) {
            const error = new Error('Specified column does not belong to this project');
            error.code = 'COLUMN_NOT_IN_PROJECT';
            throw error;
        }
    }

    const trimmedTitle = title.trim();
    const cleanDescription = description !== null && description !== undefined ? description.trim() : null;

    const task = await repo.createTask({
        project_id: projectId,
        column_id: targetColumnId,
        title: trimmedTitle,
        description: cleanDescription,
        priority: finalPriority,
        due_date: finalDueDate,
        assigned_to: finalAssignedTo,
    });

    return task;
}

async function updateTaskStatus(userId, taskId, columnId, repo = getKanbanRepo()) {
    if (!taskId || typeof taskId !== 'string') {
        const error = new Error('Task ID is required');
        error.code = 'INVALID_TASK_ID';
        throw error;
    }

    if (!columnId || typeof columnId !== 'string' || columnId.trim() === '') {
        const error = new Error('Column ID is required');
        error.code = 'INVALID_COLUMN_ID';
        throw error;
    }

    const task = await repo.getTask(taskId);
    if (!task) {
        const error = new Error('Task not found');
        error.code = 'TASK_NOT_FOUND';
        throw error;
    }

    const project =await repo.getProjectForUser(task.project_id,userId);

    if (!project) {
        const error = new Error('Task not found');
        error.code = 'TASK_NOT_FOUND';
        throw error;
    }

    const targetColumn = await repo.getColumn(columnId);
    if (!targetColumn) {
        const error = new Error('Target column not found');
        error.code = 'COLUMN_NOT_FOUND';
        throw error;
    }

    if (targetColumn.project_id !== task.project_id) {
        const error = new Error('Target column does not belong to the same project');
        error.code = 'CROSS_PROJECT_COLUMN';
        throw error;
    }

    const updatedTask = await repo.updateTaskColumn(taskId, columnId);
    return updatedTask;
}

async function updateTask(
    userId,
    taskId,
    { title, description, priority, dueDate, due_date, assignedTo, assigned_to },
    repo = getKanbanRepo(),
) {
    if (!taskId || typeof taskId !== 'string') {
        const error = new Error('Task ID is required');
        error.code = 'INVALID_TASK_ID';
        throw error;
    }

    if (title !== undefined && (typeof title !== 'string' || title.trim() === '')) {
        const error = new Error('Task title is required and must be non-empty');
        error.code = 'INVALID_TITLE';
        throw error;
    }

    if (description !== null && description !== undefined && typeof description !== 'string') {
        const error = new Error('Task description must be a string if provided');
        error.code = 'INVALID_DESCRIPTION';
        throw error;
    }

    const task = await repo.getTask(taskId);
    if (!task) {
        const error = new Error('Task not found');
        error.code = 'TASK_NOT_FOUND';
        throw error;
    }

    const project = await repo.getProjectForUser(task.project_id,userId,);

    if (!project) {
        const error = new Error('Task not found');
        error.code = 'TASK_NOT_FOUND';
        throw error;
    }

    const fieldsToUpdate = {};

    if (title !== undefined) {
        fieldsToUpdate.title = title.trim();
    }

    if (description !== undefined) {
        fieldsToUpdate.description = description !== null ? description.trim() : null;
    }

    if (priority !== undefined) {
        fieldsToUpdate.priority = validatePriority(priority);
    }

    const rawDueDate = dueDate !== undefined ? dueDate : due_date;
    if (rawDueDate !== undefined) {
        fieldsToUpdate.due_date = validateDueDate(rawDueDate);
    }

    const rawAssignedTo = assignedTo !== undefined ? assignedTo : assigned_to;
    if (rawAssignedTo !== undefined) {
        fieldsToUpdate.assigned_to = await validateAssignee(rawAssignedTo,task.project_id,repo,);
    }

    const updatedTask = await repo.updateTask(taskId, fieldsToUpdate);
    return updatedTask;
}

async function deleteTask(userId, taskId, repo = getKanbanRepo()) {
    if (!taskId || typeof taskId !== 'string') {
        const error = new Error('Task ID is required');
        error.code = 'INVALID_TASK_ID';
        throw error;
    }

    const task = await repo.getTask(taskId);
    if (!task) {
        const error = new Error('Task not found');
        error.code = 'TASK_NOT_FOUND';
        throw error;
    }

    const project = await repo.getProjectForUser(task.project_id,userId,);

    if (!project) {
        const error = new Error('Task not found');
        error.code = 'TASK_NOT_FOUND';
        throw error;
    }

    await repo.deleteTask(taskId);
    return true;
}

module.exports = {
    createTask,
    updateTask,
    updateTaskStatus,
    deleteTask,
    getKanbanRepo,
};
