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
                .send({ name: 'Review' });

            expect(res.status).toBe(401);
        });

        test('PATCH /api/columns/:id returns 401 when no auth provided', async () => {
            const res = await request(app)
                .patch(`/api/columns/${u1Columns[0].id}`)
                .send({ name: 'Renamed' });

            expect(res.status).toBe(401);
        });

        test('DELETE /api/columns/:id returns 401 when no auth provided', async () => {
            const res = await request(app)
                .delete(`/api/columns/${u1Columns[0].id}`);

            expect(res.status).toBe(401);
        });

        test('PATCH /api/projects/:projectId/columns/reorder returns 401 when no auth provided', async () => {
            const res = await request(app)
                .patch(`/api/projects/${user1Project.id}/columns/reorder`)
                .send({ columnIds: u1Columns.map(c => c.id) });

            expect(res.status).toBe(401);
        });
    });

    describe('POST /api/projects/:projectId/columns', () => {
        test('creates a column appended after existing ones and returns 201 Created', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/columns`)
                .set('x-user-id', user1.id)
                .send({ name: 'Review' });

            expect(res.status).toBe(201);
            expect(res.body.name).toBe('Review');
            expect(res.body.project_id).toBe(user1Project.id);
            expect(res.body.order_index).toBe(u1Columns.length);

            const dbColumns = await repo.getColumnsByProject(user1Project.id);
            expect(dbColumns).toHaveLength(u1Columns.length + 1);
        });

        test('returns 400 Bad Request when name is missing or blank', async () => {
            const res = await request(app)
                .post(`/api/projects/${user1Project.id}/columns`)
                .set('x-user-id', user1.id)
                .send({ name: '   ' });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/name is required/i);
        });

        test('returns 404 Not Found if project does not exist or user lacks access', async () => {
            const res = await request(app)
                .post('/api/projects/00000000-0000-0000-0000-000000000000/columns')
                .set('x-user-id', user1.id)
                .send({ name: 'Review' });

            expect(res.status).toBe(404);

            const resCross = await request(app)
                .post(`/api/projects/${user2Project.id}/columns`)
                .set('x-user-id', user1.id)
                .send({ name: 'Sneaky column' });

            expect(resCross.status).toBe(404);
        });
    });

    describe('PATCH /api/columns/:id', () => {
        test('renames the column and returns 200 OK', async () => {
            const target = u1Columns[0];

            const res = await request(app)
                .patch(`/api/columns/${target.id}`)
                .set('x-user-id', user1.id)
                .send({ name: 'Backlog' });

            expect(res.status).toBe(200);
            expect(res.body.name).toBe('Backlog');

            const dbColumn = await repo.getColumn(target.id);
            expect(dbColumn.name).toBe('Backlog');
        });

        test('returns 400 Bad Request when name is blank', async () => {
            const res = await request(app)
                .patch(`/api/columns/${u1Columns[0].id}`)
                .set('x-user-id', user1.id)
                .send({ name: '' });

            expect(res.status).toBe(400);
        });

        test('returns 404 Not Found when column does not exist or belongs to another user', async () => {
            const resGhost = await request(app)
                .patch('/api/columns/00000000-0000-0000-0000-000000000000')
                .set('x-user-id', user1.id)
                .send({ name: 'Renamed' });

            expect(resGhost.status).toBe(404);

            const resCross = await request(app)
                .patch(`/api/columns/${u1Columns[0].id}`)
                .set('x-user-id', user2.id)
                .send({ name: 'Sneaky rename' });

            expect(resCross.status).toBe(404);
        });
    });

    describe('DELETE /api/columns/:id', () => {
        test('deletes an empty column and returns 204 No Content', async () => {
            const target = u1Columns[u1Columns.length - 1];

            const res = await request(app)
                .delete(`/api/columns/${target.id}`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(204);
            expect(await repo.getColumn(target.id)).toBeNull();
        });

        test('returns 409 Conflict when the column still has tasks', async () => {
            const target = u1Columns[0];
            await repo.createTask({
                project_id: user1Project.id,
                column_id: target.id,
                title: 'Blocking task',
            });

            const res = await request(app)
                .delete(`/api/columns/${target.id}`)
                .set('x-user-id', user1.id);

            expect(res.status).toBe(409);
            expect(await repo.getColumn(target.id)).not.toBeNull();
        });

        test('returns 400 Bad Request when deleting the last column of a project', async () => {
            const singleColumnProject = await repo.createProject({
                name: 'Single column project',
                owner_id: user2.id,
                withDefaultColumns: false,
            });
            const onlyColumn = await repo.createColumn({
                project_id: singleColumnProject.id,
                name: 'Only column',
                order_index: 0,
            });

            const res = await request(app)
                .delete(`/api/columns/${onlyColumn.id}`)
                .set('x-user-id', user2.id);

            expect(res.status).toBe(400);
            expect(await repo.getColumn(onlyColumn.id)).not.toBeNull();
        });

        test('returns 404 Not Found when user does not own the project containing the column', async () => {
            const res = await request(app)
                .delete(`/api/columns/${u1Columns[0].id}`)
                .set('x-user-id', user2.id);

            expect(res.status).toBe(404);
            expect(await repo.getColumn(u1Columns[0].id)).not.toBeNull();
        });
    });

    describe('PATCH /api/projects/:projectId/columns/reorder', () => {
        test('reorders the project columns and returns 200 OK', async () => {
            const newOrder = [u1Columns[2].id, u1Columns[0].id, u1Columns[1].id];

            const res = await request(app)
                .patch(`/api/projects/${user1Project.id}/columns/reorder`)
                .set('x-user-id', user1.id)
                .send({ columnIds: newOrder });

            expect(res.status).toBe(200);
            expect(res.body.map(c => c.id)).toEqual(newOrder);

            const dbColumns = await repo.getColumnsByProject(user1Project.id);
            expect(dbColumns.map(c => c.id)).toEqual(newOrder);
        });

        test('returns 400 Bad Request when columnIds mismatch the project columns', async () => {
            const res = await request(app)
                .patch(`/api/projects/${user1Project.id}/columns/reorder`)
                .set('x-user-id', user1.id)
                .send({ columnIds: [u1Columns[0].id] });

            expect(res.status).toBe(400);
        });

        test('returns 400 Bad Request when columnIds includes a column from another project', async () => {
            const res = await request(app)
                .patch(`/api/projects/${user1Project.id}/columns/reorder`)
                .set('x-user-id', user1.id)
                .send({ columnIds: [u2Columns[0].id, ...u1Columns.slice(1).map(c => c.id)] });

            expect(res.status).toBe(400);
        });

        test('returns 404 Not Found when project does not exist or is not owned', async () => {
            const res = await request(app)
                .patch(`/api/projects/${user2Project.id}/columns/reorder`)
                .set('x-user-id', user1.id)
                .send({ columnIds: u2Columns.map(c => c.id) });

            expect(res.status).toBe(404);
        });
    });
});
