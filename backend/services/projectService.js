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

async function getProjectById(userId, projectId, repo = getKanbanRepo()) {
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

    const columns = await repo.getColumnsByProject(projectId);
    const tasks = await repo.getTasksByProject(projectId);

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
