const columnService = require('../../services/columnService');
const { KanbanRepository } = require('../../db/kanban');
const { MockMySQLPool } = require('../support/mockDb');
const { Migrator } = require('../../database/migrator');

describe('columnService unit tests', () => {
    let db;
    let repo;
    let user1;
    let user2;
    let project1;
    let project2;
    let column1A;
    let column1B;
    let column2A;

    beforeEach(async () => {
        db = new MockMySQLPool();
        const migrator = new Migrator(db);
        await migrator.up();
        repo = new KanbanRepository(db);

        user1 = await repo.createUser({
            email: 'user1@example.com',
            password_hash: 'hash1',
        });
        user2 = await repo.createUser({
            email: 'user2@example.com',
            password_hash: 'hash2',
        });

        project1 = await repo.createProject({
            name: 'Project 1',
            owner_id: user1.id,
            withDefaultColumns: false,
        });
        column1A = await repo.createColumn({
            project_id: project1.id,
            name: 'To Do',
            order_index: 0,
        });
        column1B = await repo.createColumn({
            project_id: project1.id,
            name: 'In Progress',
            order_index: 1,
        });

        project2 = await repo.createProject({
            name: 'Project 2',
            owner_id: user2.id,
            withDefaultColumns: false,
        });
        column2A = await repo.createColumn({
            project_id: project2.id,
            name: 'Backlog',
            order_index: 0,
        });
    });

    describe('createColumn', () => {
        test('creates a column with the next order_index', async () => {
            const column = await columnService.createColumn(
                user1.id,
                project1.id,
                { name: 'Done' },
                repo,
            );

            expect(column).toBeDefined();
            expect(column.name).toBe('Done');
            expect(column.project_id).toBe(project1.id);
            expect(column.order_index).toBe(2);
        });

        test('defaults order_index to 0 for the first column in an empty project', async () => {
            const emptyProject = await repo.createProject({
                name: 'Empty project',
                owner_id: user1.id,
                withDefaultColumns: false,
            });

            const column = await columnService.createColumn(
                user1.id,
                emptyProject.id,
                { name: 'Backlog' },
                repo,
            );

            expect(column.order_index).toBe(0);
        });

        test('throws INVALID_PROJECT_ID when projectId is missing or invalid', async () => {
            await expect(
                columnService.createColumn(user1.id, '', { name: 'Done' }, repo),
            ).rejects.toMatchObject({ code: 'INVALID_PROJECT_ID' });
        });

        test('throws PROJECT_NOT_FOUND when project does not exist or user does not own it', async () => {
            await expect(
                columnService.createColumn(user1.id, 'bad-proj-id', { name: 'Done' }, repo),
            ).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });

            await expect(
                columnService.createColumn(user1.id, project2.id, { name: 'Done' }, repo),
            ).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
        });

        test('throws INVALID_NAME when name is missing or blank', async () => {
            await expect(
                columnService.createColumn(user1.id, project1.id, { name: '   ' }, repo),
            ).rejects.toMatchObject({ code: 'INVALID_NAME' });
        });
    });

    describe('renameColumn', () => {
        test('renames the column and returns it', async () => {
            const updated = await columnService.renameColumn(
                user1.id,
                column1A.id,
                'Backlog',
                repo,
            );

            expect(updated.name).toBe('Backlog');

            const dbColumn = await repo.getColumn(column1A.id);
            expect(dbColumn.name).toBe('Backlog');
        });

        test('throws INVALID_COLUMN_ID when columnId is missing', async () => {
            await expect(
                columnService.renameColumn(user1.id, '', 'Backlog', repo),
            ).rejects.toMatchObject({ code: 'INVALID_COLUMN_ID' });
        });

        test('throws INVALID_NAME when name is missing or blank', async () => {
            await expect(
                columnService.renameColumn(user1.id, column1A.id, '  ', repo),
            ).rejects.toMatchObject({ code: 'INVALID_NAME' });
        });

        test('throws COLUMN_NOT_FOUND when column does not exist', async () => {
            await expect(
                columnService.renameColumn(user1.id, 'ghost-column', 'New name', repo),
            ).rejects.toMatchObject({ code: 'COLUMN_NOT_FOUND' });
        });

        test('throws COLUMN_NOT_FOUND when user does not own the project', async () => {
            await expect(
                columnService.renameColumn(user2.id, column1A.id, 'Sneaky rename', repo),
            ).rejects.toMatchObject({ code: 'COLUMN_NOT_FOUND' });
        });
    });

    describe('deleteColumn', () => {
        test('deletes an empty column when other columns remain', async () => {
            const result = await columnService.deleteColumn(user1.id, column1B.id, repo);

            expect(result).toBe(true);
            expect(await repo.getColumn(column1B.id)).toBeNull();
        });

        test('throws INVALID_COLUMN_ID when columnId is missing', async () => {
            await expect(
                columnService.deleteColumn(user1.id, '', repo),
            ).rejects.toMatchObject({ code: 'INVALID_COLUMN_ID' });
        });

        test('throws COLUMN_NOT_FOUND when column does not exist or is not owned', async () => {
            await expect(
                columnService.deleteColumn(user1.id, 'ghost-column', repo),
            ).rejects.toMatchObject({ code: 'COLUMN_NOT_FOUND' });

            await expect(
                columnService.deleteColumn(user2.id, column1A.id, repo),
            ).rejects.toMatchObject({ code: 'COLUMN_NOT_FOUND' });
        });

        test('throws COLUMN_NOT_EMPTY when the column still has tasks', async () => {
            await repo.createTask({
                project_id: project1.id,
                column_id: column1A.id,
                title: 'Blocking task',
            });

            await expect(
                columnService.deleteColumn(user1.id, column1A.id, repo),
            ).rejects.toMatchObject({ code: 'COLUMN_NOT_EMPTY' });

            expect(await repo.getColumn(column1A.id)).not.toBeNull();
        });

        test('throws LAST_COLUMN when it is the only column left in the project', async () => {
            await expect(
                columnService.deleteColumn(user2.id, column2A.id, repo),
            ).rejects.toMatchObject({ code: 'LAST_COLUMN' });

            expect(await repo.getColumn(column2A.id)).not.toBeNull();
        });
    });

    describe('reorderColumns', () => {
        test('reassigns order_index according to the provided order', async () => {
            const reordered = await columnService.reorderColumns(
                user1.id,
                project1.id,
                [column1B.id, column1A.id],
                repo,
            );

            expect(reordered.map(c => c.id)).toEqual([column1B.id, column1A.id]);
            expect(reordered[0].order_index).toBe(0);
            expect(reordered[1].order_index).toBe(1);
        });

        test('throws INVALID_PROJECT_ID when projectId is missing', async () => {
            await expect(
                columnService.reorderColumns(user1.id, '', [column1A.id], repo),
            ).rejects.toMatchObject({ code: 'INVALID_PROJECT_ID' });
        });

        test('throws PROJECT_NOT_FOUND when project does not exist or is not owned', async () => {
            await expect(
                columnService.reorderColumns(user1.id, project2.id, [column2A.id], repo),
            ).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
        });

        test('throws INVALID_COLUMN_ORDER when columnIds is not a non-empty array of strings', async () => {
            await expect(
                columnService.reorderColumns(user1.id, project1.id, [], repo),
            ).rejects.toMatchObject({ code: 'INVALID_COLUMN_ORDER' });

            await expect(
                columnService.reorderColumns(user1.id, project1.id, [42], repo),
            ).rejects.toMatchObject({ code: 'INVALID_COLUMN_ORDER' });
        });

        test('throws COLUMN_ORDER_MISMATCH when ids do not match the project columns exactly', async () => {
            await expect(
                columnService.reorderColumns(user1.id, project1.id, [column1A.id], repo),
            ).rejects.toMatchObject({ code: 'COLUMN_ORDER_MISMATCH' });

            await expect(
                columnService.reorderColumns(user1.id, project1.id, [column1A.id, column2A.id], repo),
            ).rejects.toMatchObject({ code: 'COLUMN_ORDER_MISMATCH' });
        });
    });
});
