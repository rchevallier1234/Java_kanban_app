const {
    createColumn,
    updateColumn,
    reorderColumns,
    deleteColumn,
} = require('../../services/columnService');

describe('columnService unit tests', () => {
    let mockRepo;
    const userId = 'user-1';
    const projectId = 'project-1';

    beforeEach(() => {
        mockRepo = {
            getProject: jest.fn(),
            getColumn: jest.fn(),
            getColumnsByProject: jest.fn().mockResolvedValue([{id: 'c1',project_id: projectId,order_index: 0,},{id: 'c2',project_id: projectId,order_index: 1,},]),
            createColumn: jest.fn(),
            updateColumn: jest.fn(),
            reorderColumns: jest.fn(),
            getTasksByColumn: jest.fn(),
            moveTasksToColumn: jest.fn(),
            deleteColumn: jest.fn(),
        };
    });

    describe('createColumn', () => {
        test('throws INVALID_PROJECT_ID if projectId is missing or not string', async () => {
            await expect(createColumn(userId, null, { name: 'Col' }, mockRepo))
                .rejects.toMatchObject({ code: 'INVALID_PROJECT_ID' });
        });

        test('throws PROJECT_NOT_FOUND if project does not exist', async () => {
            mockRepo.getProject.mockResolvedValue(null);
            await expect(createColumn(userId, projectId, { name: 'Col' }, mockRepo))
                .rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
        });

        test('throws PROJECT_NOT_FOUND if project owned by someone else', async () => {
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: 'other-user' });
            await expect(createColumn(userId, projectId, { name: 'Col' }, mockRepo))
                .rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
        });

        test('throws INVALID_NAME if name is empty or whitespace', async () => {
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            await expect(createColumn(userId, projectId, { name: '   ' }, mockRepo))
                .rejects.toMatchObject({ code: 'INVALID_NAME' });
        });

        test('throws INVALID_ORDER_INDEX if order_index is negative or not integer', async () => {
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            await expect(createColumn(userId, projectId, { name: 'Col', order_index: -1 }, mockRepo))
                .rejects.toMatchObject({ code: 'INVALID_ORDER_INDEX' });
        });

        test('auto-computes order_index if none provided', async () => {
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            mockRepo.getColumnsByProject.mockResolvedValue([
                { id: 'c1', order_index: 0 },
                { id: 'c2', order_index: 2 },
            ]);
            mockRepo.createColumn.mockResolvedValue({ id: 'c3', project_id: projectId, name: 'QA', order_index: 3 });

            const result = await createColumn(userId, projectId, { name: 'QA' }, mockRepo);
            expect(result.order_index).toBe(3);
            expect(mockRepo.createColumn).toHaveBeenCalledWith({
                project_id: projectId,
                name: 'QA',
                order_index: 3,
            });
        });
    });

    describe('updateColumn', () => {
        test('throws INVALID_COLUMN_ID if columnId missing', async () => {
            await expect(updateColumn(userId, null, { name: 'New' }, mockRepo))
                .rejects.toMatchObject({ code: 'INVALID_COLUMN_ID' });
        });

        test('throws COLUMN_NOT_FOUND if column does not exist', async () => {
            mockRepo.getColumn.mockResolvedValue(null);
            await expect(updateColumn(userId, 'c1', { name: 'New' }, mockRepo))
                .rejects.toMatchObject({ code: 'COLUMN_NOT_FOUND' });
        });

        test('throws COLUMN_NOT_FOUND if user is not project owner', async () => {
            mockRepo.getColumn.mockResolvedValue({ id: 'c1', project_id: projectId });
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: 'other' });
            await expect(updateColumn(userId, 'c1', { name: 'New' }, mockRepo))
                .rejects.toMatchObject({ code: 'COLUMN_NOT_FOUND' });
        });

        test('throws INVALID_NAME if name is empty', async () => {
            mockRepo.getColumn.mockResolvedValue({ id: 'c1', project_id: projectId });
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            await expect(updateColumn(userId, 'c1', { name: '' }, mockRepo))
                .rejects.toMatchObject({ code: 'INVALID_NAME' });
        });

        test('successfully updates column name', async () => {
            mockRepo.getColumn.mockResolvedValue({ id: 'c1', project_id: projectId, name: 'Old' });
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            mockRepo.updateColumn.mockResolvedValue({ id: 'c1', project_id: projectId, name: 'New' });

            const result = await updateColumn(userId, 'c1', { name: 'New' }, mockRepo);
            expect(result.name).toBe('New');
            expect(mockRepo.updateColumn).toHaveBeenCalledWith('c1', { name: 'New' });
        });
    });

    describe('reorderColumns', () => {
        test('throws INVALID_COLUMNS_ARRAY if not array or empty', async () => {
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            await expect(reorderColumns(userId, projectId, [], mockRepo))
                .rejects.toMatchObject({ code: 'INVALID_COLUMNS_ARRAY' });
        });

        test('throws DUPLICATE_COLUMN_ID if column ID appears twice', async () => {
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            mockRepo.getColumnsByProject.mockResolvedValue([
                { id: 'c1', order_index: 0 },
            ]);
            await expect(reorderColumns(userId, projectId, ['c1', 'c1'], mockRepo))
                .rejects.toMatchObject({ code: 'DUPLICATE_COLUMN_ID' });
        });

        test('throws COLUMN_NOT_IN_PROJECT if column belongs to another project', async () => {
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            mockRepo.getColumnsByProject.mockResolvedValue([
                { id: 'c1', order_index: 0 },
            ]);
            await expect(reorderColumns(userId, projectId, ['c1', 'c-other'], mockRepo))
                .rejects.toMatchObject({ code: 'COLUMN_NOT_IN_PROJECT' });
        });

        test('successfully reorders columns with object format or id array', async () => {
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            mockRepo.getColumnsByProject.mockResolvedValue([
                { id: 'c1', order_index: 0 },
                { id: 'c2', order_index: 1 },
            ]);
            mockRepo.reorderColumns.mockResolvedValue([
                { id: 'c2', order_index: 0 },
                { id: 'c1', order_index: 1 },
            ]);

            const result = await reorderColumns(userId, projectId, [
                { id: 'c2', order_index: 0 },
                { id: 'c1', order_index: 1 },
            ], mockRepo);

            expect(result).toHaveLength(2);
            expect(mockRepo.reorderColumns).toHaveBeenCalledWith(projectId, [
                { id: 'c2', order_index: 0 },
                { id: 'c1', order_index: 1 },
            ]);
        });
    });

    describe('deleteColumn', () => {
        test('deletes column when empty', async () => {
            mockRepo.getColumn.mockResolvedValue({ id: 'c1', project_id: projectId });
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            mockRepo.getTasksByColumn.mockResolvedValue([]);
            mockRepo.deleteColumn.mockResolvedValue(true);

            const result = await deleteColumn(userId, 'c1', {}, mockRepo);
            expect(result).toBe(true);
            expect(mockRepo.deleteColumn).toHaveBeenCalledWith('c1');
        });

        test('rejects deletion with COLUMN_NOT_EMPTY when column has tasks and no option provided', async () => {
            mockRepo.getColumn.mockResolvedValue({ id: 'c1', project_id: projectId });
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            mockRepo.getTasksByColumn.mockResolvedValue([{ id: 't1' }]);

            await expect(deleteColumn(userId, 'c1', {}, mockRepo))
                .rejects.toMatchObject({ code: 'COLUMN_NOT_EMPTY' });
            expect(mockRepo.deleteColumn).not.toHaveBeenCalled();
        });

        test('moves tasks and deletes column when moveToColumnId is provided', async () => {
            mockRepo.getColumn.mockImplementation(id => {
                if (id === 'c1') return Promise.resolve({ id: 'c1', project_id: projectId });
                if (id === 'c2') return Promise.resolve({ id: 'c2', project_id: projectId });
                return Promise.resolve(null);
            });
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            mockRepo.getTasksByColumn.mockResolvedValue([{ id: 't1' }, { id: 't2' }]);
            mockRepo.moveTasksToColumn.mockResolvedValue(2);
            mockRepo.deleteColumn.mockResolvedValue(true);

            const result = await deleteColumn(userId, 'c1', { moveToColumnId: 'c2' }, mockRepo);
            expect(result).toBe(true);
            expect(mockRepo.moveTasksToColumn).toHaveBeenCalledWith('c1', 'c2');
            expect(mockRepo.deleteColumn).toHaveBeenCalledWith('c1');
        });

        test('throws SAME_TARGET_COLUMN if moveToColumnId is identical to columnId', async () => {
            mockRepo.getColumn.mockResolvedValue({ id: 'c1', project_id: projectId });
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            mockRepo.getTasksByColumn.mockResolvedValue([{ id: 't1' }]);

            await expect(deleteColumn(userId, 'c1', { moveToColumnId: 'c1' }, mockRepo))
                .rejects.toMatchObject({ code: 'SAME_TARGET_COLUMN' });
        });

        test('throws TARGET_COLUMN_NOT_IN_PROJECT if moveToColumnId belongs to different project', async () => {
            mockRepo.getColumn.mockImplementation(id => {
                if (id === 'c1') return Promise.resolve({ id: 'c1', project_id: projectId });
                if (id === 'c-other') return Promise.resolve({ id: 'c-other', project_id: 'other-project' });
                return Promise.resolve(null);
            });
            mockRepo.getProject.mockResolvedValue({ id: projectId, owner_id: userId });
            mockRepo.getTasksByColumn.mockResolvedValue([{ id: 't1' }]);

            await expect(deleteColumn(userId, 'c1', { moveToColumnId: 'c-other' }, mockRepo))
                .rejects.toMatchObject({ code: 'TARGET_COLUMN_NOT_IN_PROJECT' });
        });
    });
});
