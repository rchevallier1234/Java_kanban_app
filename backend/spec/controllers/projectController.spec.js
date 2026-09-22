const projectController = require('../../controllers/projectController');
const projectService = require('../../services/projectService');

jest.mock('../../services/projectService');

describe('projectController', () => {
    let req;
    let res;

    let originalConsoleError;

    beforeEach(() => {
        jest.clearAllMocks();
        originalConsoleError = console.error;
        console.error = jest.fn();
        req = {
            user: { id: 'user-123' },
            body: {},
            params: {},
        };
        res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn().mockReturnThis(),
        };
    });

    afterEach(() => {
        console.error = originalConsoleError;
    });

    describe('POST /api/projects (create)', () => {
        test('returns 201 Created and project object on valid payload', async () => {
            req.body = {
                name: 'New Kanban Project',
                description: 'Project description',
            };

            const createdProject = {
                id: 'proj-1',
                name: 'New Kanban Project',
                description: 'Project description',
                owner_id: 'user-123',
            };

            projectService.createProject.mockResolvedValue(createdProject);

            await projectController.create(req, res);

            expect(projectService.createProject).toHaveBeenCalledWith('user-123', {
                name: 'New Kanban Project',
                description: 'Project description',
            });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(createdProject);
        });

        test('returns 400 Bad Request when name is missing or invalid', async () => {
            req.body = { description: 'Missing name' };
            const error = new Error('Project name is required and must be non-empty');
            error.code = 'INVALID_NAME';
            projectService.createProject.mockRejectedValue(error);

            await projectController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({
                error: 'Project name is required and must be non-empty',
            });
        });

        test('returns 400 Bad Request when description is not a string', async () => {
            req.body = { name: 'Valid Name', description: 12345 };
            const error = new Error('Project description must be a string if provided');
            error.code = 'INVALID_DESCRIPTION';
            projectService.createProject.mockRejectedValue(error);

            await projectController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({
                error: 'Project description must be a string if provided',
            });
        });

        test('returns 500 Internal Server Error on unexpected failure', async () => {
            req.body = { name: 'Crash Project' };
            projectService.createProject.mockRejectedValue(new Error('DB failure'));

            await projectController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({
                error: 'Failed to create project',
            });
        });
    });

    describe('GET /api/projects (getAll)', () => {
        test('returns 200 OK with list of projects for authenticated user', async () => {
            const mockProjects = [
                { id: 'p1', name: 'Project 1', owner_id: 'user-123' },
                { id: 'p2', name: 'Project 2', owner_id: 'user-123' },
            ];

            projectService.getProjects.mockResolvedValue(mockProjects);

            await projectController.getAll(req, res);

            expect(projectService.getProjects).toHaveBeenCalledWith('user-123');
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(mockProjects);
        });

        test('returns 500 on unexpected failure', async () => {
            projectService.getProjects.mockRejectedValue(new Error('Unexpected'));

            await projectController.getAll(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({
                error: 'Failed to retrieve projects',
            });
        });
    });

    describe('GET /api/projects/:id (getById)', () => {
        test('returns 200 OK with project, columns and tasks', async () => {
            req.params = { id: 'proj-1' };
            const fullProject = {
                id: 'proj-1',
                name: 'Main Board',
                owner_id: 'user-123',
                columns: [
                    { id: 'col-1', name: 'To Do', tasks: [{ id: 'task-1', title: 'Task 1' }] },
                    { id: 'col-2', name: 'In Progress', tasks: [] },
                    { id: 'col-3', name: 'Done', tasks: [] },
                ],
                tasks: [{ id: 'task-1', title: 'Task 1', column_id: 'col-1' }],
            };

            projectService.getProjectById.mockResolvedValue(fullProject);

            await projectController.getById(req, res);

            expect(projectService.getProjectById).toHaveBeenCalledWith('user-123', 'proj-1');
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(fullProject);
        });

        test('passes priority and due_date query filters to projectService', async () => {
            req.params = { id: 'proj-1' };
            req.query = { priority: 'HIGH', due_date: '2026-12-31' };

            projectService.getProjectById.mockResolvedValue({ id: 'proj-1', tasks: [] });

            await projectController.getById(req, res);

            expect(projectService.getProjectById).toHaveBeenCalledWith('user-123', 'proj-1', {
                priority: 'HIGH',
                due_date: '2026-12-31',
            });
            expect(res.status).toHaveBeenCalledWith(200);
        });

        test('returns 400 Bad Request on invalid priority or due_date query filter', async () => {
            req.params = { id: 'proj-1' };
            req.query = { priority: 'INVALID_P' };

            const err = new Error('Priority filter must be one of: LOW, MEDIUM, HIGH, URGENT');
            err.code = 'INVALID_PRIORITY_FILTER';
            projectService.getProjectById.mockRejectedValue(err);

            await projectController.getById(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Priority filter must be one of: LOW, MEDIUM, HIGH, URGENT' });
        });

        test('returns 404 Not Found when project does not exist or user lacks access', async () => {
            req.params = { id: 'other-proj' };
            const error = new Error('Project not found');
            error.code = 'PROJECT_NOT_FOUND';
            projectService.getProjectById.mockRejectedValue(error);

            await projectController.getById(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({
                error: 'Project not found',
            });
        });

        test('returns 400 Bad Request when project ID is invalid', async () => {
            req.params = { id: '' };
            const error = new Error('Project ID is required');
            error.code = 'INVALID_PROJECT_ID';
            projectService.getProjectById.mockRejectedValue(error);

            await projectController.getById(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({
                error: 'Project ID is required',
            });
        });

        test('returns 500 on unexpected failure', async () => {
            req.params = { id: 'proj-1' };
            projectService.getProjectById.mockRejectedValue(new Error('Crash'));

            await projectController.getById(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({
                error: 'Failed to retrieve project',
            });
        });
    });
});
