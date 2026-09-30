const request = require('supertest');
jest.mock('uuid', () => ({ v4: () => 'mock-uuid-task' }));
const app = require('../../app');
const db = require('../../db');
const { KanbanRepository } = require('../../db/kanban');
const { MockMySQLPool } = require('../support/mockDb');
const { Migrator } = require('../../database/migrator');

describe('Tasks API Integration Tests (/api/projects/:projectId/tasks & /api/tasks/:id)', () => {
    let mockPool;
    let repo;
    let user1;
    let user2;
    let user1Project;
    let user2Project;
    let u1Columns;
    let u2Columns;

    beforeEach(async () => {
        mockPool = new MockMySQLPool();
        const migrator = new Migrator(mockPool);
        await migrator.up();
        repo = new KanbanRepository(mockPool);

        jest.spyOn(db, 'getPool').mockReturnValue(mockPool);

        user1 = await repo.createUser({
            email: 'dev1@example.com',
            password_hash: 'hash1',
        });
        user2 = await repo.createUser({
            email: 'dev2@example.com',
            password_hash: 'hash2',
        });

        // user1 has a project with default columns (To Do, In Progress, Done)
        user1Project = await repo.createProject({
            name: 'User 1 Board',
            owner_id: user1.id,
            withDefaultColumns: true,
        });
        u1Columns = await repo.getColumnsByProject(user1Project.id);

        // user2 has a project with default columns
        user2Project = await repo.createProject({
            name: 'User 2 Board',
            owner_id: user2.id,
            withDefaultColumns: true,
        });
        u2Columns = await repo.getColumnsByProject(user2Project.id);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe('Authentication enforcement', () => {
        test('POST /api/projects/:projectId/tasks returns 401 when no auth provided', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .send({ title: 'Unauthorized Task' });

            expect(res.status).toBe(401);
            expect(res.body.error).toMatch(/unauthorized/i);
        });

        test('PATCH /api/tasks/:id/status returns 401 when no auth provided', async () => {
            const res = await request(app)
                .patch('/api/tasks/fake-id/status')
                .send({ columnId: u1Columns[1].id });

            expect(res.status).toBe(401);
        });

        test('PATCH /api/tasks/:id returns 401 when no auth provided', async () => {
            const res = await request(app)
                .patch('/api/tasks/fake-id')
                .send({ title: 'Unauthorized edit' });

            expect(res.status).toBe(401);
        });

        test('DELETE /api/tasks/:id returns 401 when no auth provided', async () => {
            const res = await request(app)
                .delete('/api/tasks/fake-id');

            expect(res.status).toBe(401);
        });
    });

    describe('POST /api/projects/:projectId/tasks', () => {
        test('creates task in first column by default and returns 201 Created', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .set('x-user-id', user1.id)
                .send({
                    title: 'Refactor Auth Service',
                    description: 'Split into smaller helpers',
                });

            expect(res.status).toBe(201);
            expect(res.body).toBeDefined();
            expect(res.body.id).toBeDefined();
            expect(res.body.title).toBe('Refactor Auth Service');
            expect(res.body.description).toBe('Split into smaller helpers');
            expect(res.body.project_id).toBe(user1Project.id);
            // Defaulted to first column (To Do)
            expect(res.body.column_id).toBe(u1Columns[0].id);

            // Verify in DB
            const dbTask = await repo.getTask(res.body.id);
            expect(dbTask).toBeDefined();
            expect(dbTask.title).toBe('Refactor Auth Service');
            expect(dbTask.column_id).toBe(u1Columns[0].id);
        });

        test('creates task in explicitly specified columnId within project', async () => {
            const inProgressCol = u1Columns.find(c => c.name === 'In Progress');

            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .set('x-user-id', user1.id)
                .send({
                    title: 'WIP Task',
                    columnId: inProgressCol.id,
                });

            expect(res.status).toBe(201);
            expect(res.body.column_id).toBe(inProgressCol.id);
        });

        test('creates task with priority, due_date, and assigned_to', async () => {
            const futureDate = new Date(Date.now() + 86400000).toISOString();
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .set('x-user-id', user1.id)
                .send({
                    title: 'Important task',
                    priority: 'HIGH',
                    due_date: futureDate,
                    assigned_to: user1.id,
                });

            expect(res.status).toBe(201);
            expect(res.body.priority).toBe('HIGH');
            expect(res.body.due_date).toBe(futureDate);
            expect(res.body.assigned_to).toBe(user1.id);

            const dbTask = await repo.getTask(res.body.id);
            expect(dbTask.priority).toBe('HIGH');
            expect(dbTask.due_date).toBe(futureDate);
            expect(dbTask.assigned_to).toBe(user1.id);
        });

        test('returns 400 Bad Request when priority is invalid', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .set('x-user-id', user1.id)
                .send({
                    title: 'Task invalid priority',
                    priority: 'CRITICAL',
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/priority must be one of/i);
        });

        test('returns 400 Bad Request when due_date is in the past', async () => {
            const pastDate = new Date(Date.now() - 86400000).toISOString();
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .set('x-user-id', user1.id)
                .send({
                    title: 'Task past due date',
                    due_date: pastDate,
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/cannot be in the past/i);
        });

        test('returns 400 Bad Request when assigned_to user does not exist', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .set('x-user-id', user1.id)
                .send({
                    title: 'Task non-existent assignee',
                    assigned_to: '00000000-0000-0000-0000-000000000000',
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/assigned user not found/i);
        });

        test('returns 400 Bad Request when title is missing or whitespace', async () => {
            const res1 = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .set('x-user-id', user1.id)
                .send({ description: 'No title' });

            expect(res1.status).toBe(400);
            expect(res1.body.error).toMatch(/title is required/i);

            const res2 = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .set('x-user-id', user1.id)
                .send({ title: '   ' });

            expect(res2.status).toBe(400);
            expect(res2.body.error).toMatch(/title is required/i);
        });

        test('returns 400 Bad Request when columnId does not belong to project', async () => {
            // column from user2's project
            const foreignCol = u2Columns[0];

            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .set('x-user-id', user1.id)
                .send({
                    title: 'Cross project column attempt',
                    columnId: foreignCol.id,
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/belong to this project/i);
        });

        test('returns 404 Not Found if project does not exist or user lacks access', async () => {
            const res = await request(app)
                .post('/api/projects/00000000-0000-0000-0000-000000000000/tasks')
                .set('x-user-id', user1.id)
                .send({ title: 'Valid title' });

            expect(res.status).toBe(404);
            expect(res.body.error).toMatch(/project not found/i);

            // User 1 trying to post task into User 2's project
            const resCross = await request(app)
                .post(`/api/projects/${user2Project.id}/tasks`)
                .set('x-user-id', user1.id)
                .send({ title: 'Sneaky Task' });

            expect(resCross.status).toBe(404);
            expect(resCross.body.error).toMatch(/project not found/i);
        });
    });

    describe('PATCH /api/tasks/:id/status', () => {
        let createdTask;

        beforeEach(async () => {
            createdTask = await repo.createTask({
                project_id: user1Project.id,
                column_id: u1Columns[0].id,
                title: 'Task to move',
                description: 'initial status To Do',
            });
        });

        test('updates task column reference and returns 200 OK with updated task', async () => {
            const targetCol = u1Columns.find(c => c.name === 'Done');

            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}/status`)
                .set('x-user-id', user1.id)
                .send({ columnId: targetCol.id });

            expect(res.status).toBe(200);
            expect(res.body.id).toBe(createdTask.id);
            expect(res.body.column_id).toBe(targetCol.id);

            // Verify in DB
            const dbTask = await repo.getTask(createdTask.id);
            expect(dbTask.column_id).toBe(targetCol.id);
        });

        test('returns 400 Bad Request when columnId is missing or empty', async () => {
            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}/status`)
                .set('x-user-id', user1.id)
                .send({});

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/column id is required/i);
        });

        test('returns 400 Bad Request when columnId belongs to another project (cross-project validation)', async () => {
            // column from user2's project
            const foreignCol = u2Columns[0];

            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}/status`)
                .set('x-user-id', user1.id)
                .send({ columnId: foreignCol.id });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/belong to the same project/i);

            // Verify task did not change column
            const dbTask = await repo.getTask(createdTask.id);
            expect(dbTask.column_id).toBe(u1Columns[0].id);
        });

        test('returns 404 Not Found when columnId does not exist at all', async () => {
            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}/status`)
                .set('x-user-id', user1.id)
                .send({ columnId: 'non-existent-col-id' });

            expect(res.status).toBe(404);
            expect(res.body.error).toMatch(/column not found/i);
        });

        test('returns 404 Not Found when task does not exist or user lacks access', async () => {
            const resNonExistent = await request(app)
                .patch('/api/tasks/00000000-0000-0000-0000-000000000000/status')
                .set('x-user-id', user1.id)
                .send({ columnId: u1Columns[1].id });

            expect(resNonExistent.status).toBe(404);
            expect(resNonExistent.body.error).toMatch(/task not found/i);

            // User 2 trying to move User 1's task
            const resOtherUser = await request(app)
                .patch(`/api/tasks/${createdTask.id}/status`)
                .set('x-user-id', user2.id)
                .send({ columnId: u2Columns[0].id });

            expect(resOtherUser.status).toBe(404);
            expect(resOtherUser.body.error).toMatch(/task not found/i);
        });
    });

    describe('PATCH /api/tasks/:id', () => {
        let createdTask;

        beforeEach(async () => {
            createdTask = await repo.createTask({
                project_id: user1Project.id,
                column_id: u1Columns[0].id,
                title: 'Task to edit',
                description: 'old description',
            });
        });

        test('updates task title and description and returns 200 OK', async () => {
            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}`)
                .set('x-user-id', user1.id)
                .send({
                    title: 'Edited title',
                    description: 'Edited description',
                });

            expect(res.status).toBe(200);
            expect(res.body.id).toBe(createdTask.id);
            expect(res.body.title).toBe('Edited title');
            expect(res.body.description).toBe('Edited description');

            const dbTask = await repo.getTask(createdTask.id);
            expect(dbTask.title).toBe('Edited title');
            expect(dbTask.description).toBe('Edited description');
        });

        test('updates task priority, due_date, and assigned_to through PATCH', async () => {
            const futureDate = new Date(Date.now() + 100000000).toISOString();
            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}`)
                .set('x-user-id', user1.id)
                .send({
                    priority: 'URGENT',
                    due_date: futureDate,
                    assigned_to: user1.id,
                });

            expect(res.status).toBe(200);
            expect(res.body.priority).toBe('URGENT');
            expect(res.body.due_date).toBe(futureDate);
            expect(res.body.assigned_to).toBe(user1.id);

            const dbTask = await repo.getTask(createdTask.id);
            expect(dbTask.priority).toBe('URGENT');
            expect(dbTask.due_date).toBe(futureDate);
            expect(dbTask.assigned_to).toBe(user1.id);
        });

        test('returns 400 Bad Request on PATCH with invalid priority', async () => {
            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}`)
                .set('x-user-id', user1.id)
                .send({ priority: 'INVALID_VALUE' });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/priority must be one of/i);
        });

        test('returns 400 Bad Request on PATCH with past due_date', async () => {
            const pastDate = new Date(Date.now() - 500000).toISOString();
            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}`)
                .set('x-user-id', user1.id)
                .send({ due_date: pastDate });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/cannot be in the past/i);
        });

        test('updates only the description when title is omitted', async () => {
            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}`)
                .set('x-user-id', user1.id)
                .send({
                    description: 'Edited only description',
                });

            expect(res.status).toBe(200);
            expect(res.body.title).toBe('Task to edit');
            expect(res.body.description).toBe('Edited only description');
        });

        test('returns 400 Bad Request when title is empty', async () => {
            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}`)
                .set('x-user-id', user1.id)
                .send({ title: '   ' });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/title is required/i);
        });

        test('returns 400 Bad Request when payload contains invalid keys', async () => {
            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}`)
                .set('x-user-id', user1.id)
                .send({ title: 'Valid', columnId: u1Columns[1].id });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/can be updated/i);
        });

        test('returns 404 Not Found when task does not exist', async () => {
            const res = await request(app)
                .patch('/api/tasks/00000000-0000-0000-0000-000000000000')
                .set('x-user-id', user1.id)
                .send({ title: 'Valid title' });

            expect(res.status).toBe(404);
            expect(res.body.error).toMatch(/task not found/i);
        });

        test('returns 404 Not Found when user tries to edit another user task', async () => {
            const res = await request(app)
                .patch(`/api/tasks/${createdTask.id}`)
                .set('x-user-id', user2.id)
                .send({ title: 'Sneaky edit' });

            expect(res.status).toBe(404);
            expect(res.body.error).toMatch(/task not found/i);
        });
    });

    describe('DELETE /api/tasks/:id', () => {
        let createdTask;

        beforeEach(async () => {
            createdTask = await repo.createTask({
                project_id: user1Project.id,
                column_id: u1Columns[0].id,
                title: 'Task to be deleted',
            });
        });

        test('removes task from database and returns 204 No Content', async () => {
            const res = await request(app)
                .delete(`/api/tasks/${createdTask.id}`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(204);
            expect(res.body).toEqual({});

            // Verify removed from database
            const dbTask = await repo.getTask(createdTask.id);
            expect(dbTask).toBeNull();
        });

        test('returns 404 Not Found when task does not exist', async () => {
            const res = await request(app)
                .delete('/api/tasks/00000000-0000-0000-0000-000000000000')
                .set('x-user-id', user1.id);

            expect(res.status).toBe(404);
            expect(res.body.error).toMatch(/task not found/i);
        });

        test('returns 404 Not Found when user does not own project containing task', async () => {
            const res = await request(app)
                .delete(`/api/tasks/${createdTask.id}`)
                .set('x-user-id', user2.id);

            expect(res.status).toBe(404);
            expect(res.body.error).toMatch(/task not found/i);

            // Verify task still exists in DB
            const dbTask = await repo.getTask(createdTask.id);
            expect(dbTask).not.toBeNull();
        });
    });

    describe('Editor collaboration permissions', () => {
        beforeEach(async () => {
            await repo.addProjectMember({
                projectId: user1Project.id,
                userId: user2.id,
                role: 'EDITOR',
            });
        });

        test('allows an editor to create, move, update and delete a task', async () => {
            const createRes = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .set('x-user-id', user2.id)
                .send({
                    title: 'Collaborative task',
                    assigned_to: user2.id,
                });

            expect(createRes.status).toBe(201);
            expect(createRes.body.assigned_to).toBe(user2.id);

            const moveRes = await request(app)
                .patch(`/api/tasks/${createRes.body.id}/status`)
                .set('x-user-id', user2.id)
                .send({ columnId: u1Columns[1].id });

            expect(moveRes.status).toBe(200);
            expect(moveRes.body.column_id).toBe(u1Columns[1].id);

            const updateRes = await request(app)
                .patch(`/api/tasks/${createRes.body.id}`)
                .set('x-user-id', user2.id)
                .send({ title: 'Updated by editor' });

            expect(updateRes.status).toBe(200);
            expect(updateRes.body.title).toBe('Updated by editor');

            const deleteRes = await request(app)
                .delete(`/api/tasks/${createRes.body.id}`)
                .set('x-user-id', user2.id);

            expect(deleteRes.status).toBe(204);
            await expect(repo.getTask(createRes.body.id)).resolves.toBeNull();
        });

        test('rejects assignment to a user outside the project', async () => {
            const outsider = await repo.createUser({
                email: 'outsider@example.com',
                password_hash: 'hash3',
            });

            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/tasks`)
                .set('x-user-id', user1.id)
                .send({
                    title: 'Invalid assignment',
                    assigned_to: outsider.id,
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/project member/i);
        });
    });
});
