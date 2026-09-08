const projectService = require('../services/projectService');

async function create(req, res) {
    try {
        const userId = req.user?.id;
        const { name, description } = req.body || {};

        const project = await projectService.createProject(userId, { name, description });

        return res.status(201).json(project);
    } catch (error) {
        if (error.code === 'INVALID_NAME' || error.code === 'INVALID_DESCRIPTION') {
            return res.status(400).json({
                error: error.message,
            });
        }

        console.error('Failed to create project:', error);
        return res.status(500).json({
            error: 'Failed to create project',
        });
    }
}

async function getAll(req, res) {
    try {
        const userId = req.user?.id;
        const projects = await projectService.getProjects(userId);

        return res.status(200).json(projects);
    } catch (error) {
        console.error('Failed to get projects:', error);
        return res.status(500).json({
            error: 'Failed to retrieve projects',
        });
    }
}

async function getById(req, res) {
    try {
        const userId = req.user?.id;
        const { id } = req.params;

        const project = await projectService.getProjectById(userId, id);

        return res.status(200).json(project);
    } catch (error) {
        if (error.code === 'PROJECT_NOT_FOUND') {
            return res.status(404).json({
                error: 'Project not found',
            });
        }

        if (error.code === 'INVALID_PROJECT_ID') {
            return res.status(400).json({
                error: error.message,
            });
        }

        console.error('Failed to get project by id:', error);
        return res.status(500).json({
            error: 'Failed to retrieve project',
        });
    }
}

module.exports = {
    create,
    getAll,
    getById,
};
