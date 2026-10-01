const request = require('supertest');
jest.mock('uuid', () => ({ v4: () => 'mock-uuid-generated' }));
const app = require('../../app');
const db = require('../../db');
const { KanbanRepository } = require('../../db/kanban');
const { MockMySQLPool } = require('../support/mockDb');
const { Migrator } = require('../../database/migrator');

describe('Projects API Integration Tests (/api/projects)', () => {
    let mockPool;
    let repo;
    let user1;
    let user2;

    beforeEach(async () => {
        mockPool = new MockMySQLPool();
        const migrator = new Migrator(mockPool);
        await migrator.up();
        repo = new KanbanRepository(mockPool);

        jest.spyOn(db, 'getPool').mockReturnValue(mockPool);

        user1 = await repo.createUser({
            email: 'user1@example.com',
            password_hash: 'hash1',
        });
        user2 = await repo.createUser({
            email: 'user2@example.com',
            password_hash: 'hash2',
        });
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe('Authentication enforcement', () => {
        test('returns 401 Unauthorized when no user auth header is provided', async () => {
            const res = await request(app)
                .post('/api/projects')
                .send({ name: 'Unauthorized Project' });

            expect(res.status).toBe(401);
            expect(res.body).toEqual({
                error: 'Unauthorized: Authentication required',
            });
        });

        test('returns 401 Unauthorized when empty x-user-id header is provided', async () => {
            const res = await request(app)
                .get('/api/projects')
                .set('x-user-id', '   ');

            expect(res.status).toBe(401);
        });
    });

    describe('POST /api/projects', () => {
        test('validates payload: 400 Bad Request when name is missing', async () => {
            const res = await request(app)
                .post('/api/projects')
                .set('x-user-id', user1.id)
                .send({ description: 'No name provided' });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/name is required/i);
        });

        test('validates payload: 400 Bad Request when name is empty whitespace', async () => {
            const res = await request(app)
                .post('/api/projects')
                .set('x-user-id', user1.id)
                .send({ name: '   ', description: 'Blank name' });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/name is required/i);
        });

        test('validates payload: 400 Bad Request when description is invalid type', async () => {
            const res = await request(app)
                .post('/api/projects')
                .set('x-user-id', user1.id)
                .send({ name: 'Valid Project', description: 12345 });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/description must be a string/i);
        });

        test('creates project, saves in DB, creates default columns (To Do, In Progress, Done) and returns 201', async () => {
            const res = await request(app)
                .post('/api/projects')
                .set('x-user-id', user1.id)
                .send({
                    name: 'Roadmap 2026',
                    description: 'Q1 and Q2 planning',
                });

            expect(res.status).toBe(201);
            expect(res.body).toBeDefined();
            expect(res.body.id).toBeDefined();
            expect(res.body.name).toBe('Roadmap 2026');
            expect(res.body.description).toBe('Q1 and Q2 planning');
            expect(res.body.owner_id).toBe(user1.id);

            // Verify database persistence
            const dbProject = await repo.getProject(res.body.id);
            expect(dbProject).toBeDefined();
            expect(dbProject.name).toBe('Roadmap 2026');

            // Verify default columns creation in DB
            const columns = await repo.getColumnsByProject(res.body.id);
            expect(columns).toHaveLength(3);
            expect(columns.map(c => c.name)).toEqual(['To Do', 'In Progress', 'Done']);
        });
    });

    describe('GET /api/projects', () => {
        test('returns owned and shared projects for authenticated user', async () => {
            await repo.createProject({ name: 'User 1 Board A', owner_id: user1.id });
            await repo.createProject({ name: 'User 1 Board B', owner_id: user1.id });
            const sharedProject = await repo.createProject({ name: 'Shared Board', owner_id: user2.id });
            await repo.createProject({ name: 'User 2 Board Secret', owner_id: user2.id });
            await repo.addProjectMember({
                projectId: sharedProject.id,
                userId: user1.id,
                role: 'EDITOR',
            });

            const res = await request(app)
                .get('/api/projects')
                .set('x-user-id', user1.id);

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body)).toBe(true);
            expect(res.body).toHaveLength(3);
            expect(res.body.map(p => p.name)).toEqual([
                'User 1 Board A',
                'User 1 Board B',
                'Shared Board',
            ]);
            expect(res.body.find(p => p.id === sharedProject.id).current_user_role).toBe('EDITOR');
        });

        test('returns 200 OK with empty array if user has no projects', async () => {
            const res = await request(app)
                .get('/api/projects')
                .set('x-user-id', user1.id);

            expect(res.status).toBe(200);
            expect(res.body).toEqual([]);
        });
    });

    describe('GET /api/projects/:id', () => {
        test('returns 200 OK with project, its columns and tasks', async () => {
            const project = await repo.createProject({
                name: 'Sprint Board',
                description: 'Active sprint',
                owner_id: user1.id,
                withDefaultColumns: true,
            });

            const columns = await repo.getColumnsByProject(project.id);
            const todoColumn = columns.find(c => c.name === 'To Do');

            const task = await repo.createTask({
                column_id: todoColumn.id,
                project_id: project.id,
                title: 'Implement tests',
                description: 'Write supertest integration tests',
            });

            const res = await request(app)
                .get(`/api/projects/${project.id}`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(200);
            expect(res.body.id).toBe(project.id);
            expect(res.body.name).toBe('Sprint Board');
            expect(res.body.columns).toHaveLength(3);

            const fetchedTodoCol = res.body.columns.find(c => c.name === 'To Do');
            expect(fetchedTodoCol.tasks).toHaveLength(1);
            expect(fetchedTodoCol.tasks[0].id).toBe(task.id);
            expect(fetchedTodoCol.tasks[0].title).toBe('Implement tests');

            expect(res.body.tasks).toHaveLength(1);
            expect(res.body.tasks[0].id).toBe(task.id);
        });

        test('filters project tasks by priority query parameter', async () => {
            const project = await repo.createProject({
                name: 'Filtered Project',
                owner_id: user1.id,
                withDefaultColumns: true,
            });

            const columns = await repo.getColumnsByProject(project.id);

            await repo.createTask({
                column_id: columns[0].id,
                project_id: project.id,
                title: 'Low task',
                priority: 'LOW',
            });
            await repo.createTask({
                column_id: columns[0].id,
                project_id: project.id,
                title: 'Urgent task',
                priority: 'URGENT',
            });

            const res = await request(app)
                .get(`/api/projects/${project.id}?priority=URGENT`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(200);
            expect(res.body.tasks).toHaveLength(1);
            expect(res.body.tasks[0].title).toBe('Urgent task');
            expect(res.body.tasks[0].priority).toBe('URGENT');
            expect(res.body.columns[0].tasks).toHaveLength(1);
            expect(res.body.columns[0].tasks[0].title).toBe('Urgent task');
        });

        test('filters project tasks by due_date query parameter', async () => {
            const project = await repo.createProject({
                name: 'Date Filter Project',
                owner_id: user1.id,
                withDefaultColumns: true,
            });

            const columns = await repo.getColumnsByProject(project.id);

            await repo.createTask({
                column_id: columns[0].id,
                project_id: project.id,
                title: 'Due today',
                due_date: '2026-12-25T08:00:00.000Z',
            });
            await repo.createTask({
                column_id: columns[0].id,
                project_id: project.id,
                title: 'Due tomorrow',
                due_date: '2026-12-26T08:00:00.000Z',
            });

            const res = await request(app)
                .get(`/api/projects/${project.id}?due_date=2026-12-25`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(200);
            expect(res.body.tasks).toHaveLength(1);
            expect(res.body.tasks[0].title).toBe('Due today');
        });

        test('returns 400 Bad Request if priority filter is invalid', async () => {
            const project = await repo.createProject({
                name: 'Filter Test Project',
                owner_id: user1.id,
            });

            const res = await request(app)
                .get(`/api/projects/${project.id}?priority=INVALID`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/priority filter must be one of/i);
        });

        test('returns 404 Not Found if project does not exist', async () => {
            const res = await request(app)
                .get('/api/projects/00000000-0000-0000-0000-000000000000')
                .set('x-user-id', user1.id);

            expect(res.status).toBe(404);
            expect(res.body).toEqual({
                error: 'Project not found',
            });
        });

        test('returns 404 Not Found if user lacks access (project belongs to someone else)', async () => {
            const project = await repo.createProject({
                name: 'User 2 Secret Project',
                owner_id: user2.id,
            });

            const res = await request(app)
                .get(`/api/projects/${project.id}`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(404);
            expect(res.body).toEqual({
                error: 'Project not found',
            });
        });

        test('returns project details to an accepted editor', async () => {
            const project = await repo.createProject({
                name: 'Shared project',
                owner_id: user1.id,
                withDefaultColumns: true,
            });
            await repo.addProjectMember({
                projectId: project.id,
                userId: user2.id,
                role: 'EDITOR',
            });

            const res = await request(app)
                .get(`/api/projects/${project.id}`)
                .set('x-user-id', user2.id);

            expect(res.status).toBe(200);
            expect(res.body.id).toBe(project.id);
            expect(res.body.current_user_role).toBe('EDITOR');
            expect(res.body.members).toEqual(expect.arrayContaining([
                expect.objectContaining({ id: user1.id, role: 'OWNER' }),
                expect.objectContaining({ id: user2.id, role: 'EDITOR' }),
            ]));
        });
    });
});
