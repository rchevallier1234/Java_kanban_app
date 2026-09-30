const db = require('../db');
const {
    KanbanRepository,
} = require('../db/kanban');

const VALID_PRIORITIES = [
    'LOW',
    'MEDIUM',
    'HIGH',
    'URGENT',
];

function getKanbanRepo() {
    return new KanbanRepository(
        db.getPool(),
    );
}

function createError(code, message) {
    const error = new Error(message);
    error.code = code;

    return error;
}

async function createProject(
    userId,
    {
        name,
        description = null,
    },
    repo = getKanbanRepo(),
) {
    if (
        !name ||
        typeof name !== 'string' ||
        name.trim() === ''
    ) {
        throw createError(
            'INVALID_NAME',
            'Project name is required and must be non-empty',
        );
    }

    if (
        description !== null &&
        description !== undefined &&
        typeof description !== 'string'
    ) {
        throw createError(
            'INVALID_DESCRIPTION',
            'Project description must be a string if provided',
        );
    }

    const trimmedName = name.trim();

    const cleanDescription =
        description !== null &&
        description !== undefined
            ? description.trim()
            : null;

    const project = await repo.createProject({
        name: trimmedName,
        description: cleanDescription,
        owner_id: userId,
        withDefaultColumns: true,
    });

    return {
        ...project,
        current_user_role: 'OWNER',
    };
}

async function getProjects(
    userId,
    repo = getKanbanRepo(),
) {
    if (
        typeof userId !== 'string' ||
        userId.trim() === ''
    ) {
        throw createError(
            'AUTHENTICATION_REQUIRED',
            'Authentication required',
        );
    }

    return repo.getProjectsForUser(userId);
}

async function getProjectById(
    userId,
    projectId,
    filters = {},
    repo,
) {
    let actualFilters = filters;
    let actualRepo = repo;

    if (
        filters &&
        typeof filters.getProject ===
            'function'
    ) {
        actualRepo = filters;
        actualFilters = {};
    }

    if (!actualRepo) {
        actualRepo = getKanbanRepo();
    }

    if (
        !projectId ||
        typeof projectId !== 'string'
    ) {
        throw createError(
            'INVALID_PROJECT_ID',
            'Project ID is required',
        );
    }

    const project =
        await actualRepo.getProjectForUser(
            projectId,
            userId,
        );

    if (!project) {
        throw createError(
            'PROJECT_NOT_FOUND',
            'Project not found',
        );
    }

    const sanitizedFilters = {};

    if (actualFilters.priority) {
        const priority =
            typeof actualFilters.priority ===
            'string'
                ? actualFilters.priority
                    .toUpperCase()
                : '';

        if (
            !VALID_PRIORITIES.includes(
                priority,
            )
        ) {
            throw createError(
                'INVALID_PRIORITY_FILTER',
                `Priority filter must be one of: ${VALID_PRIORITIES.join(', ')}`,
            );
        }

        sanitizedFilters.priority =
            priority;
    }

    const rawDueDate =
        actualFilters.due_date ||
        actualFilters.dueDate;

    if (rawDueDate) {
        if (
            typeof rawDueDate !==
                'string' ||
            Number.isNaN(
                new Date(
                    rawDueDate,
                ).getTime(),
            )
        ) {
            throw createError(
                'INVALID_DUE_DATE_FILTER',
                'Due date filter must be a valid date string',
            );
        }

        sanitizedFilters.due_date =
            rawDueDate;
    }

    const columns =
        await actualRepo
            .getColumnsByProject(
                projectId,
            );

    const tasks =
        await actualRepo
            .getTasksByProject(
                projectId,
                sanitizedFilters,
            );

    const members =
        await actualRepo
            .getProjectMembers(
                projectId,
            );

    const columnsWithTasks =
        columns.map(function (column) {
            return {
                ...column,
                tasks: tasks.filter(
                    function (task) {
                        return (
                            task.column_id ===
                            column.id
                        );
                    },
                ),
            };
        });

    return {
        ...project,
        columns: columnsWithTasks,
        tasks,
        members,
    };
}

module.exports = {
    createProject,
    getProjects,
    getProjectById,
    getKanbanRepo,
};