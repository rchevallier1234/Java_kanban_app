const request = require('supertest');
jest.mock('uuid', () => ({ v4: () => 'mock-uuid-column' }));
const app = require('../../app');
const db = require('../../db');
const { KanbanRepository } = require('../../db/kanban');
const { MockMySQLPool } = require('../support/mockDb');
const { Migrator } = require('../../database/migrator');

describe('Columns API Integration Tests (/api/projects/:projectId/columns & /api/columns/:id)', () => {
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

        user1Project = await repo.createProject({
            name: 'User 1 Board',
            owner_id: user1.id,
            withDefaultColumns: true,
        });
        u1Columns = await repo.getColumnsByProject(user1Project.id);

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
        test('POST /api/projects/:projectId/columns returns 401 when no auth provided', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/columns`)
                .send({ name: 'Testing' });

            expect(res.status).toBe(401);
            expect(res.body.error).toMatch(/unauthorized/i);
        });

        test('PATCH /api/columns/:id returns 401 when no auth provided', async () => {
            const res = await request(app)
                .patch(`/api/columns/${u1Columns[0].id}`)
                .send({ name: 'Renamed' });

            expect(res.status).toBe(401);
        });

        test('PATCH /api/projects/:projectId/columns/reorder returns 401 when no auth provided', async () => {
            const res = await request(app)
                .patch(`/api/projects/${user1Project.id}/columns/reorder`)
                .send({ columns: [{ id: u1Columns[0].id, order_index: 0 }] });

            expect(res.status).toBe(401);
        });

        test('DELETE /api/columns/:id returns 401 when no auth provided', async () => {
            const res = await request(app)
                .delete(`/api/columns/${u1Columns[0].id}`);

            expect(res.status).toBe(401);
        });
    });

    describe('POST /api/projects/:projectId/columns', () => {
        test('validates name is required and non-empty', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/columns`)
                .set('x-user-id', user1.id)
                .send({ name: '   ' });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/name is required/i);
        });

        test('creates custom column with auto-incremented order_index by default', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/columns`)
                .set('x-user-id', user1.id)
                .send({ name: 'QA Review' });

            expect(res.status).toBe(201);
            expect(res.body.name).toBe('QA Review');
            expect(res.body.project_id).toBe(user1Project.id);
            expect(res.body.order_index).toBe(3); // 0: To Do, 1: In Progress, 2: Done -> 3: QA Review
        });

        test('creates custom column with specified order_index', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/columns`)
                .set('x-user-id', user1.id)
                .send({ name: 'Blocked', order_index: 10 });

            expect(res.status).toBe(201);
            expect(res.body.name).toBe('Blocked');
            expect(res.body.order_index).toBe(10);
        });

        test('rejects negative order_index with 400', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/columns`)
                .set('x-user-id', user1.id)
                .send({ name: 'Invalid Index', order_index: -2 });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/order index/i);
        });

        test('returns 404 when project belongs to another user', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/columns`)
                .set('x-user-id', user2.id)
                .send({ name: 'Hacked Col' });

            expect(res.status).toBe(404);
            expect(res.body.error).toMatch(/project not found/i);
        });
    });

    describe('PATCH /api/columns/:id (rename)', () => {
        test('successfully renames column and returns 200', async () => {
            const targetCol = u1Columns[0];
            const res = await request(app)
                .patch(`/api/columns/${targetCol.id}`)
                .set('x-user-id', user1.id)
                .send({ name: 'Backlog' });

            expect(res.status).toBe(200);
            expect(res.body.id).toBe(targetCol.id);
            expect(res.body.name).toBe('Backlog');

            const fromDb = await repo.getColumn(targetCol.id);
            expect(fromDb.name).toBe('Backlog');
        });

        test('rejects empty or whitespace name with 400', async () => {
            const res = await request(app)
                .patch(`/api/columns/${u1Columns[0].id}`)
                .set('x-user-id', user1.id)
                .send({ name: '   ' });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/name is required/i);
        });

        test('rejects update when attempting to change disallowed fields', async () => {
            const res = await request(app)
                .patch(`/api/columns/${u1Columns[0].id}`)
                .set('x-user-id', user1.id)
                .send({ project_id: user2Project.id });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/only name/i);
        });

        test('returns 404 when column does not exist or user is not project owner', async () => {
            const res = await request(app)
                .patch(`/api/columns/${u1Columns[0].id}`)
                .set('x-user-id', user2.id)
                .send({ name: 'Forbidden' });

            expect(res.status).toBe(404);
            expect(res.body.error).toMatch(/column not found/i);
        });
    });

    describe('PATCH /api/projects/:projectId/columns/reorder', () => {
        test('reorders columns atomically and returns 200 with all columns in order', async () => {
            // u1Columns has: [To Do (0), In Progress (1), Done (2)]
            const reorderedList = [
                { id: u1Columns[2].id, order_index: 0 }, // Done first
                { id: u1Columns[0].id, order_index: 1 }, // To Do second
                { id: u1Columns[1].id, order_index: 2 }, // In Progress third
            ];

            const res = await request(app)
                .patch(`/api/projects/${user1Project.id}/columns/reorder`)
                .set('x-user-id', user1.id)
                .send({ columns: reorderedList });

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body)).toBe(true);
            expect(res.body).toHaveLength(3);
            expect(res.body[0].id).toBe(u1Columns[2].id);
            expect(res.body[0].order_index).toBe(0);
            expect(res.body[1].id).toBe(u1Columns[0].id);
            expect(res.body[1].order_index).toBe(1);
            expect(res.body[2].id).toBe(u1Columns[1].id);
            expect(res.body[2].order_index).toBe(2);

            // Verify project query returns them in new order
            const projectRes = await request(app)
                .get(`/api/projects/${user1Project.id}`)
                .set('x-user-id', user1.id);
            expect(projectRes.body.columns[0].id).toBe(u1Columns[2].id);
        });

        test('also accepts array directly as request body', async () => {
            const reorderedList = [
                { id: u1Columns[1].id, order_index: 0 },
                { id: u1Columns[0].id, order_index: 1 },
            ];

            const res = await request(app)
                .patch(`/api/projects/${user1Project.id}/columns/reorder`)
                .set('x-user-id', user1.id)
                .send(reorderedList);

            expect(res.status).toBe(200);
            expect(res.body[0].id).toBe(u1Columns[1].id);
        });

        test('rejects if a column belongs to another project', async () => {
            const badList = [
                { id: u1Columns[0].id, order_index: 0 },
                { id: u2Columns[0].id, order_index: 1 }, // belongs to user2Project
            ];

            const res = await request(app)
                .patch(`/api/projects/${user1Project.id}/columns/reorder`)
                .set('x-user-id', user1.id)
                .send({ columns: badList });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/column does not belong/i);
        });

        test('rejects duplicate column IDs in reorder payload', async () => {
            const dupList = [
                { id: u1Columns[0].id, order_index: 0 },
                { id: u1Columns[0].id, order_index: 1 },
            ];

            const res = await request(app)
                .patch(`/api/projects/${user1Project.id}/columns/reorder`)
                .set('x-user-id', user1.id)
                .send({ columns: dupList });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/duplicate/i);
        });
    });

    describe('DELETE /api/columns/:id', () => {
        test('deletes empty column and returns 204 No Content', async () => {
            // Done column is currently empty
            const doneCol = u1Columns[2];

            const res = await request(app)
                .delete(`/api/columns/${doneCol.id}`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(204);

            const check = await repo.getColumn(doneCol.id);
            expect(check).toBeNull();
        });

        test('rejects deletion when column contains tasks (non-empty rule)', async () => {
            const targetCol = u1Columns[0];
            // Add a task to targetCol
            await repo.createTask({
                column_id: targetCol.id,
                project_id: user1Project.id,
                title: 'Existing Task In Column',
            });

            const res = await request(app)
                .delete(`/api/columns/${targetCol.id}`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(409);
            expect(res.body.error).toMatch(/non-empty/i);

            // Verify column still exists
            const check = await repo.getColumn(targetCol.id);
            expect(check).not.toBeNull();
        });

        test('moves tasks to target column and deletes source column when moveToColumnId query param is provided', async () => {
            const sourceCol = u1Columns[0];
            const destCol = u1Columns[1];

            const task1 = await repo.createTask({
                column_id: sourceCol.id,
                project_id: user1Project.id,
                title: 'Task 1 to move',
            });
            const task2 = await repo.createTask({
                column_id: sourceCol.id,
                project_id: user1Project.id,
                title: 'Task 2 to move',
            });

            const res = await request(app)
                .delete(`/api/columns/${sourceCol.id}?moveToColumnId=${destCol.id}`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(204);

            // Verify source column is deleted
            const checkSource = await repo.getColumn(sourceCol.id);
            expect(checkSource).toBeNull();

            // Verify tasks are moved to destCol
            const t1After = await repo.getTask(task1.id);
            const t2After = await repo.getTask(task2.id);
            expect(t1After.column_id).toBe(destCol.id);
            expect(t2After.column_id).toBe(destCol.id);
        });

        test('moves tasks when moveToColumnId is passed in request body', async () => {
            const sourceCol = u1Columns[0];
            const destCol = u1Columns[1];

            const task = await repo.createTask({
                column_id: sourceCol.id,
                project_id: user1Project.id,
                title: 'Body moveToColumnId Task',
            });

            const res = await request(app)
                .delete(`/api/columns/${sourceCol.id}`)
                .set('x-user-id', user1.id)
                .send({ moveToColumnId: destCol.id });

            expect(res.status).toBe(204);

            const tAfter = await repo.getTask(task.id);
            expect(tAfter.column_id).toBe(destCol.id);
        });

        test('rejects moveToColumnId if target column belongs to another project', async () => {
            const sourceCol = u1Columns[0];
            await repo.createTask({
                column_id: sourceCol.id,
                project_id: user1Project.id,
                title: 'Cross project move',
            });

            const res = await request(app)
                .delete(`/api/columns/${sourceCol.id}?moveToColumnId=${u2Columns[0].id}`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/target column/i);
        });

        test('returns 404 when column does not exist or belongs to another user', async () => {
            const res = await request(app)
                .delete(`/api/columns/${u1Columns[0].id}`)
                .set('x-user-id', user2.id);

            expect(res.status).toBe(404);
            expect(res.body.error).toMatch(/column not found/i);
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

        test('allows an editor to create and rename a column', async () => {
            const createRes = await request(app)
                .post(`/api/projects/${user1Project.id}/columns`)
                .set('x-user-id', user2.id)
                .send({ name: 'Editor column' });

            expect(createRes.status).toBe(201);

            const renameRes = await request(app)
                .patch(`/api/columns/${createRes.body.id}`)
                .set('x-user-id', user2.id)
                .send({ name: 'Renamed by editor' });

            expect(renameRes.status).toBe(200);
            expect(renameRes.body.name).toBe('Renamed by editor');
        });

        test('allows an editor to reorder columns', async () => {
            const reordered = [
                { id: u1Columns[2].id, order_index: 0 },
                { id: u1Columns[1].id, order_index: 1 },
                { id: u1Columns[0].id, order_index: 2 },
            ];

            const res = await request(app)
                .patch(`/api/projects/${user1Project.id}/columns/reorder`)
                .set('x-user-id', user2.id)
                .send({ columns: reordered });

            expect(res.status).toBe(200);
            expect(res.body[0].id).toBe(u1Columns[2].id);
        });

        test('allows an editor to delete an empty column', async () => {
            const res = await request(app)
                .delete(`/api/columns/${u1Columns[2].id}`)
                .set('x-user-id', user2.id);

            expect(res.status).toBe(204);
            await expect(repo.getColumn(u1Columns[2].id)).resolves.toBeNull();
        });
    });
});
