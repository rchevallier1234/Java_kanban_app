const projectController = require('../../controllers/projectController');
const projectService = require('../../services/projectService');

jest.mock('../../services/projectService');
jest.mock('../../logger', () => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    getTraceContext: jest.fn(() => ({ trace_id: null, span_id: null })),
}));

describe('projectController unit tests', () => {
    let req;
    let res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            user: { id: 'user-123' },
            body: {},
            params: {},
            query: {},
        };
        res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn().mockReturnThis(),
        };
    });

    describe('create', () => {
        test('returns 201 with the created project', async () => {
            req.body = { name: 'Project', description: 'Description' };
            const project = {
                id: 'project-1',
                name: 'Project',
                description: 'Description',
                owner_id: 'user-123',
                current_user_role: 'OWNER',
            };
            projectService.createProject.mockResolvedValue(project);

            await projectController.create(req, res);

            expect(projectService.createProject).toHaveBeenCalledWith('user-123', {
                name: 'Project',
                description: 'Description',
            });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(project);
        });

        test.each(['INVALID_NAME', 'INVALID_DESCRIPTION'])(
            'returns 400 for %s',
            async code => {
                const error = new Error('Invalid project data');
                error.code = code;
                projectService.createProject.mockRejectedValue(error);

                await projectController.create(req, res);

                expect(res.status).toHaveBeenCalledWith(400);
                expect(res.json).toHaveBeenCalledWith({ error: error.message });
            },
        );

        test('returns 500 for an unexpected error', async () => {
            projectService.createProject.mockRejectedValue(new Error('Database error'));

            await projectController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create project' });
        });
    });

    describe('getAll', () => {
        test('returns owned and shared projects', async () => {
            const projects = [
                {
                    id: 'owned-project',
                    owner_id: 'user-123',
                    current_user_role: 'OWNER',
                },
                {
                    id: 'shared-project',
                    owner_id: 'owner-456',
                    current_user_role: 'EDITOR',
                },
            ];
            projectService.getProjects.mockResolvedValue(projects);

            await projectController.getAll(req, res);

            expect(projectService.getProjects).toHaveBeenCalledWith('user-123');
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(projects);
        });

        test('returns 500 for an unexpected error', async () => {
            projectService.getProjects.mockRejectedValue(new Error('Database error'));

            await projectController.getAll(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to retrieve projects' });
        });
    });

    describe('getById', () => {
        test('returns a collaborative project with members', async () => {
            req.params.id = 'project-1';
            const project = {
                id: 'project-1',
                owner_id: 'owner-456',
                current_user_role: 'EDITOR',
                members: [
                    { id: 'owner-456', role: 'OWNER' },
                    { id: 'user-123', role: 'EDITOR' },
                ],
                columns: [],
                tasks: [],
            };
            projectService.getProjectById.mockResolvedValue(project);

            await projectController.getById(req, res);

            expect(projectService.getProjectById).toHaveBeenCalledWith(
                'user-123',
                'project-1',
                {},
            );
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(project);
        });

        test('passes task filters to the service', async () => {
            req.params.id = 'project-1';
            req.query = { priority: 'HIGH', due_date: '2026-12-31' };
            projectService.getProjectById.mockResolvedValue({ id: 'project-1' });

            await projectController.getById(req, res);

            expect(projectService.getProjectById).toHaveBeenCalledWith(
                'user-123',
                'project-1',
                { priority: 'HIGH', due_date: '2026-12-31' },
            );
        });

        test.each([
            'INVALID_PROJECT_ID',
            'INVALID_PRIORITY_FILTER',
            'INVALID_DUE_DATE_FILTER',
        ])('returns 400 for %s', async code => {
            req.params.id = 'project-1';
            const error = new Error('Invalid request');
            error.code = code;
            projectService.getProjectById.mockRejectedValue(error);

            await projectController.getById(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: error.message });
        });

        test('returns 404 when user has no project access', async () => {
            req.params.id = 'private-project';
            const error = new Error('Project not found');
            error.code = 'PROJECT_NOT_FOUND';
            projectService.getProjectById.mockRejectedValue(error);

            await projectController.getById(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Project not found' });
        });

        test('returns 500 for an unexpected error', async () => {
            req.params.id = 'project-1';
            projectService.getProjectById.mockRejectedValue(new Error('Database error'));

            await projectController.getById(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to retrieve project' });
        });
    });
});
