const db = require('../db');
const { KanbanRepository } = require('../db/kanban');

function getKanbanRepo() {
    return new KanbanRepository(db.getPool());
}

async function createProject(userId, { name, description = null }, repo = getKanbanRepo()) {
    if (!name || typeof name !== 'string' || name.trim() === '') {
        const error = new Error('Project name is required and must be non-empty');
        error.code = 'INVALID_NAME';
        throw error;
    }

    if (description !== null && description !== undefined && typeof description !== 'string') {
        const error = new Error('Project description must be a string if provided');
        error.code = 'INVALID_DESCRIPTION';
        throw error;
    }

    const trimmedName = name.trim();
    const cleanDescription = description !== null && description !== undefined ? description.trim() : null;

    const project = await repo.createProject({
        name: trimmedName,
        description: cleanDescription,
        owner_id: userId,
        withDefaultColumns: true,
    });

    return project;
}

async function getProjects(userId, repo = getKanbanRepo()) {
    return repo.getProjectsByOwner(userId);
}

const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

async function getProjectById(userId, projectId, filters = {}, repo) {
    let actualFilters = filters;
    let actualRepo = repo;

    if (filters && typeof filters.getProject === 'function') {
        actualRepo = filters;
        actualFilters = {};
    }

    if (!actualRepo) {
        actualRepo = getKanbanRepo();
    }

    if (!projectId || typeof projectId !== 'string') {
        const error = new Error('Project ID is required');
        error.code = 'INVALID_PROJECT_ID';
        throw error;
    }

    const project = await actualRepo.getProject(projectId);

    if (!project || project.owner_id !== userId) {
        const error = new Error('Project not found');
        error.code = 'PROJECT_NOT_FOUND';
        throw error;
    }

    const sanitizedFilters = {};
    if (actualFilters.priority) {
        const p = typeof actualFilters.priority === 'string' ? actualFilters.priority.toUpperCase() : '';
        if (!VALID_PRIORITIES.includes(p)) {
            const error = new Error(`Priority filter must be one of: ${VALID_PRIORITIES.join(', ')}`);
            error.code = 'INVALID_PRIORITY_FILTER';
            throw error;
        }
        sanitizedFilters.priority = p;
    }

    const rawDueDate = actualFilters.due_date || actualFilters.dueDate;
    if (rawDueDate) {
        if (typeof rawDueDate !== 'string' || isNaN(new Date(rawDueDate).getTime())) {
            const error = new Error('Due date filter must be a valid date string');
            error.code = 'INVALID_DUE_DATE_FILTER';
            throw error;
        }
        sanitizedFilters.due_date = rawDueDate;
    }

    const columns = await actualRepo.getColumnsByProject(projectId);
    const tasks = await actualRepo.getTasksByProject(projectId, sanitizedFilters);

    const columnsWithTasks = columns.map(col => ({
        ...col,
        tasks: tasks.filter(task => task.column_id === col.id),
    }));

    return {
        ...project,
        columns: columnsWithTasks,
        tasks,
    };
}

module.exports = {
    createProject,
    getProjects,
    getProjectById,
    getKanbanRepo,
};
