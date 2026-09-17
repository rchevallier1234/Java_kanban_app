const projectService = require('../services/projectService');
const logger = require('../logger');

function getAuthenticatedUserId(req) {
    const userId = (req.auth && req.auth.userId) || (req.user && req.user.id);

    if (!userId) {
        const error = new Error('Authentication required');
        error.code = 'AUTHENTICATION_REQUIRED';
        throw error;
    }

    return userId;
}

function handleError(res, error, message) {
    if (error.code === 'AUTHENTICATION_REQUIRED') {
        return res.status(401).json({
            error: error.message,
        });
    }

    if (
        error.code === 'INVALID_NAME' ||
        error.code === 'INVALID_DESCRIPTION' ||
        error.code === 'INVALID_PROJECT_ID' ||
        error.code === 'INVALID_PRIORITY_FILTER' ||
        error.code === 'INVALID_DUE_DATE_FILTER'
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

    logger.error(message, { error });

    return res.status(500).json({
        error: message,
    });
}

async function create(req, res) {
    try {
        const userId = getAuthenticatedUserId(req);
        const { name, description } = req.body || {};

        const project = await projectService.createProject(
            userId,
            {
                name,
                description,
            },
        );
        logger.info('project created', {
            projectId: project.id,
            userId,
        });

        return res.status(201).json(project);
    } catch (error) {
        return handleError(
            res,
            error,
            'Failed to create project',
        );
    }
}

async function getAll(req, res) {
    try {
        const userId = getAuthenticatedUserId(req);

        const projects = await projectService.getProjects(
            userId,
        );

        return res.status(200).json(projects);
    } catch (error) {
        return handleError(
            res,
            error,
            'Failed to retrieve projects',
        );
    }
}

async function getById(req, res) {
    try {
        const userId = getAuthenticatedUserId(req);
        const { id } = req.params;
        const { priority, due_date, dueDate } = req.query || {};
        const filters = {};
        if (priority) filters.priority = priority;
        if (due_date || dueDate) filters.due_date = due_date || dueDate;

        const project = Object.keys(filters).length > 0
            ? await projectService.getProjectById(userId, id, filters)
            : await projectService.getProjectById(userId, id);

        return res.status(200).json(project);
    } catch (error) {
        return handleError(
            res,
            error,
            'Failed to retrieve project',
        );
    }
}

module.exports = {
    create,
    getAll,
    getById,
};