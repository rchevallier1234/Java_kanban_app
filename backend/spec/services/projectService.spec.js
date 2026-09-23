const projectService = require('../../services/projectService');
const { KanbanRepository, DEFAULT_COLUMNS } = require('../../db/kanban');
const { MockMySQLPool } = require('../support/mockDb');
const { Migrator } = require('../../database/migrator');

describe('projectService unit tests', () => {
    let db;
    let repo;
    let userId;

    beforeEach(async () => {
        db = new MockMySQLPool();
        const migrator = new Migrator(db);
        await migrator.up();
        repo = new KanbanRepository(db);

        const user = await repo.createUser({
            email: 'user@example.com',
            password_hash: 'hashed',
        });
        userId = user.id;
    });

    describe('createProject', () => {
        test('creates a project with trimmed name, description and default columns', async () => {
            const project = await projectService.createProject(
                userId,
                { name: '  My New Board  ', description: '  Board description  ' },
                repo,
            );

            expect(project).toBeDefined();
            expect(project.name).toBe('My New Board');
            expect(project.description).toBe('Board description');
            expect(project.owner_id).toBe(userId);

            const columns = await repo.getColumnsByProject(project.id);
            expect(columns).toHaveLength(3);
            expect(columns.map(c => c.name)).toEqual(['To Do', 'In Progress', 'Done']);
        });

        test('allows null or omitted description', async () => {
            const project = await projectService.createProject(
                userId,
                { name: 'No Desc' },
                repo,
            );

            expect(project.name).toBe('No Desc');
            expect(project.description).toBeNull();
        });

        test('throws INVALID_NAME when name is missing or whitespace only', async () => {
            await expect(projectService.createProject(userId, { name: '' }, repo))
                .rejects.toThrow('Project name is required and must be non-empty');

            await expect(projectService.createProject(userId, { name: '   ' }, repo))
                .rejects.toThrow('Project name is required and must be non-empty');

            await expect(projectService.createProject(userId, {}, repo))
                .rejects.toThrow('Project name is required and must be non-empty');

            await expect(projectService.createProject(userId, { name: 123 }, repo))
                .rejects.toThrow('Project name is required and must be non-empty');
        });

        test('throws INVALID_DESCRIPTION when description is not a string', async () => {
            await expect(projectService.createProject(userId, { name: 'Test', description: 1234 }, repo))
                .rejects.toThrow('Project description must be a string if provided');
        });
    });

    describe('getProjects', () => {
        test('returns only projects belonging to user', async () => {
            const otherUser = await repo.createUser({ email: 'other@example.com' });

            await projectService.createProject(userId, { name: 'User 1 Proj' }, repo);
            await projectService.createProject(otherUser.id, { name: 'User 2 Proj' }, repo);

            const userProjects = await projectService.getProjects(userId, repo);
            expect(userProjects).toHaveLength(1);
            expect(userProjects[0].name).toBe('User 1 Proj');
        });
    });

    describe('getProjectById', () => {
        test('returns project with nested columns and tasks', async () => {
            const created = await projectService.createProject(userId, { name: 'Full Board' }, repo);
            const columns = await repo.getColumnsByProject(created.id);
            const todoCol = columns.find(c => c.name === 'To Do');

            const task = await repo.createTask({
                column_id: todoCol.id,
                project_id: created.id,
                title: 'First Task',
                description: 'First task details',
            });

            const project = await projectService.getProjectById(userId, created.id, repo);
            expect(project.id).toBe(created.id);
            expect(project.columns).toHaveLength(3);

            const fetchedTodoCol = project.columns.find(c => c.name === 'To Do');
            expect(fetchedTodoCol.tasks).toHaveLength(1);
            expect(fetchedTodoCol.tasks[0].id).toBe(task.id);
            expect(project.tasks).toHaveLength(1);
        });

        test('filters tasks by priority and due_date in getProjectById', async () => {
            const created = await projectService.createProject(userId, { name: 'Filtered Board' }, repo);
            const columns = await repo.getColumnsByProject(created.id);
            const todoCol = columns.find(c => c.name === 'To Do');

            await repo.createTask({
                column_id: todoCol.id,
                project_id: created.id,
                title: 'Low priority',
                priority: 'LOW',
                due_date: '2026-10-10T12:00:00.000Z',
            });
            await repo.createTask({
                column_id: todoCol.id,
                project_id: created.id,
                title: 'High priority',
                priority: 'HIGH',
                due_date: '2026-10-25T12:00:00.000Z',
            });

            const filteredByPriority = await projectService.getProjectById(userId, created.id, { priority: 'HIGH' }, repo);
            expect(filteredByPriority.tasks).toHaveLength(1);
            expect(filteredByPriority.tasks[0].title).toBe('High priority');

            const filteredByDate = await projectService.getProjectById(userId, created.id, { due_date: '2026-10-10' }, repo);
            expect(filteredByDate.tasks).toHaveLength(1);
            expect(filteredByDate.tasks[0].title).toBe('Low priority');
        });

        test('throws INVALID_PRIORITY_FILTER when priority filter is invalid', async () => {
            const created = await projectService.createProject(userId, { name: 'Board' }, repo);
            await expect(projectService.getProjectById(userId, created.id, { priority: 'UNKNOWN' }, repo))
                .rejects.toThrow('Priority filter must be one of: LOW, MEDIUM, HIGH, URGENT');
        });

        test('throws INVALID_DUE_DATE_FILTER when due date filter is invalid', async () => {
            const created = await projectService.createProject(userId, { name: 'Board' }, repo);
            await expect(projectService.getProjectById(userId, created.id, { due_date: 'invalid-date' }, repo))
                .rejects.toThrow('Due date filter must be a valid date string');
        });

        test('throws PROJECT_NOT_FOUND if project does not exist', async () => {
            await expect(projectService.getProjectById(userId, 'non-existent-id', repo))
                .rejects.toThrow('Project not found');
        });

        test('throws PROJECT_NOT_FOUND if user is not the owner (access control)', async () => {
            const otherUser = await repo.createUser({ email: 'owner2@example.com' });
            const created = await projectService.createProject(otherUser.id, { name: 'Private Board' }, repo);

            await expect(projectService.getProjectById(userId, created.id, repo))
                .rejects.toThrow('Project not found');
        });

        test('throws INVALID_PROJECT_ID if id is missing or not a string', async () => {
            await expect(projectService.getProjectById(userId, null, repo))
                .rejects.toThrow('Project ID is required');
        });
    });
});
