const taskService = require('../services/taskService');
const logger = require('../logger');
const { publishDomainEvent } = require('../events/publisher');
const { EVENT_TYPES } = require('../events/types');
const { getEventContext } = require('../middleware/eventContext');

function publishTaskAssigned(task, context) {
    publishDomainEvent(EVENT_TYPES.TASK_ASSIGNED, {
        projectId: task?.project_id,
        payload: { task },
        taskId: task?.id == null ? null : String(task.id),
        assigneeId: task?.assigned_to ?? null,
        assignedBy: context.actorId,
        previousAssigneeId: null,
    }, context);
}

async function create(req, res) {
    try {
        const userId = req.user?.id;
        const { projectId } = req.params;
        const { title, description, columnId, priority, dueDate, due_date, assignedTo, assigned_to } = req.body || {};

        const task = await taskService.createTask(userId, projectId, {
            title,
            description,
            columnId,
            priority,
            dueDate,
            due_date,
            assignedTo,
            assigned_to,
        });
        logger.info('task created', {
            taskId: task.id,
            projectId,
            userId,
        });

        const context = getEventContext(req);
        publishDomainEvent(EVENT_TYPES.TASK_CREATED, {
            projectId: task?.project_id ?? projectId,
            payload: { task },
        }, context);
        if (task?.assigned_to) {
            publishTaskAssigned({ ...task, project_id: task.project_id ?? projectId }, context);
        }

        return res.status(201).json(task);
    } catch (error) {
        if (
            error.code === 'INVALID_TITLE' ||
            error.code === 'INVALID_DESCRIPTION' ||
            error.code === 'INVALID_COLUMN_ID' ||
            error.code === 'INVALID_PROJECT_ID' ||
            error.code === 'COLUMN_NOT_IN_PROJECT' ||
            error.code === 'NO_COLUMNS_IN_PROJECT' ||
            error.code === 'INVALID_PRIORITY' ||
            error.code === 'INVALID_DUE_DATE' ||
            error.code === 'PAST_DUE_DATE' ||
            error.code === 'INVALID_ASSIGNEE' ||
            error.code === 'ASSIGNEE_NOT_PROJECT_MEMBER' ||
            error.code === 'USER_NOT_FOUND'
        ) {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (error.code === 'PROJECT_NOT_FOUND') {
            return res.status(404).json({
                error: 'Project not found',
            });
        }

        logger.error('Failed to create task', { error });
        return res.status(500).json({
            error: 'Failed to create task',
        });
    }
}

async function updateStatus(req, res) {
    try {
        const userId = req.user?.id;
        const { id } = req.params;
        const { columnId } = req.body || {};

        const task = await taskService.updateTaskStatus(userId, id, columnId);
        logger.info('task status updated', {
            taskId: id,
            columnId,
            userId,
        });

        publishDomainEvent(EVENT_TYPES.TASK_MOVED, {
            projectId: task?.project_id,
            payload: { task },
        }, getEventContext(req));

        return res.status(200).json(task);
    } catch (error) {
        if (
            error.code === 'INVALID_COLUMN_ID' ||
            error.code === 'INVALID_TASK_ID' ||
            error.code === 'CROSS_PROJECT_COLUMN'
        ) {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (error.code === 'TASK_NOT_FOUND' || error.code === 'COLUMN_NOT_FOUND') {
            return res.status(404).json({
                error: error.code === 'COLUMN_NOT_FOUND' ? 'Target column not found' : 'Task not found',
            });
        }

        logger.error('Failed to update task status', { error });
        return res.status(500).json({
            error: 'Failed to update task status',
        });
    }
}

async function update(req, res) {
    try {
        const userId = req.user?.id;
        const { id } = req.params;
        const payload = req.body;

        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
            return res.status(400).json({
                error: 'Request body must be an object',
            });
        }

        const allowedKeys = ['title', 'description', 'priority', 'dueDate', 'due_date', 'assignedTo', 'assigned_to'];
        const payloadKeys = Object.keys(payload);
        if (payloadKeys.length === 0 || payloadKeys.some(key => !allowedKeys.includes(key))) {
            return res.status(400).json({
                error: 'Only title, description, priority, due_date, and assigned_to can be updated',
            });
        }

        const { title, description, priority, dueDate, due_date, assignedTo, assigned_to } = payload;
        const task = await taskService.updateTask(userId, id, {
            title,
            description,
            priority,
            dueDate,
            due_date,
            assignedTo,
            assigned_to,
        });
        logger.info('task updated', {
            taskId: id,
            userId,
        });

        const context = getEventContext(req);
        publishDomainEvent(EVENT_TYPES.TASK_UPDATED, {
            projectId: task?.project_id,
            payload: { task },
        }, context);
        if (assignedTo !== undefined || assigned_to !== undefined) {
            publishTaskAssigned(task, context);
        }

        return res.status(200).json(task);
    } catch (error) {
        if (
            error.code === 'INVALID_TASK_ID' ||
            error.code === 'INVALID_TITLE' ||
            error.code === 'INVALID_DESCRIPTION' ||
            error.code === 'INVALID_PRIORITY' ||
            error.code === 'INVALID_DUE_DATE' ||
            error.code === 'PAST_DUE_DATE' ||
            error.code === 'INVALID_ASSIGNEE' ||
            error.code === 'ASSIGNEE_NOT_PROJECT_MEMBER' ||
            error.code === 'USER_NOT_FOUND'
        ) {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (error.code === 'TASK_NOT_FOUND') {
            return res.status(404).json({
                error: 'Task not found',
            });
        }

        logger.error('Failed to update task', { error });
        return res.status(500).json({
            error: 'Failed to update task',
        });
    }
}

async function remove(req, res) {
    try {
        const userId = req.user?.id;
        const { id } = req.params;

        const task = await taskService.deleteTask(userId, id);
        logger.info('task deleted', {
            taskId: id,
            userId,
        });

        publishDomainEvent(EVENT_TYPES.TASK_DELETED, {
            projectId: task?.project_id,
            payload: { taskId: task?.id ?? id },
        }, getEventContext(req));

        return res.status(204).send();
    } catch (error) {
        if (error.code === 'INVALID_TASK_ID') {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (error.code === 'TASK_NOT_FOUND') {
            return res.status(404).json({
                error: 'Task not found',
            });
        }

        logger.error('Failed to delete task', { error });
        return res.status(500).json({
            error: 'Failed to delete task',
        });
    }
}

module.exports = {
    create,
    update,
    updateStatus,
    remove,
};
