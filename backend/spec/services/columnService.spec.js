const {
    createColumn,
    updateColumn,
    reorderColumns,
    deleteColumn,
} = require('../../services/columnService');

describe('columnService unit tests', () => {
    const userId = 'user-1';
    const projectId = 'project-1';
    let repo;

    beforeEach(() => {
        repo = {
            getProjectForUser: jest.fn(),
            getColumn: jest.fn(),
            getColumnsByProject: jest.fn(),
            createColumn: jest.fn(),
            updateColumn: jest.fn(),
            reorderColumns: jest.fn(),
            getTasksByColumn: jest.fn(),
            moveTasksToColumn: jest.fn(),
            deleteColumn: jest.fn(),
        };
    });

    describe('createColumn', () => {
        test('creates a column for an owner', async () => {
            repo.getProjectForUser.mockResolvedValue({
                id: projectId,
                owner_id: userId,
                current_user_role: 'OWNER',
            });
            repo.getColumnsByProject.mockResolvedValue([
                { id: 'c1', order_index: 0 },
                { id: 'c2', order_index: 2 },
            ]);
            repo.createColumn.mockResolvedValue({
                id: 'c3',
                project_id: projectId,
                name: 'QA',
                order_index: 3,
            });

            const result = await createColumn(
                userId,
                projectId,
                { name: '  QA  ' },
                repo,
            );

            expect(repo.getProjectForUser).toHaveBeenCalledWith(projectId, userId);
            expect(repo.createColumn).toHaveBeenCalledWith({
                project_id: projectId,
                name: 'QA',
                order_index: 3,
            });
            expect(result.order_index).toBe(3);
        });

        test('allows an editor to create a column', async () => {
            repo.getProjectForUser.mockResolvedValue({
                id: projectId,
                owner_id: 'owner-1',
                current_user_role: 'EDITOR',
            });
            repo.getColumnsByProject.mockResolvedValue([]);
            repo.createColumn.mockResolvedValue({
                id: 'c1',
                project_id: projectId,
                name: 'Review',
                order_index: 0,
            });

            await expect(
                createColumn(userId, projectId, { name: 'Review' }, repo),
            ).resolves.toEqual(expect.objectContaining({ name: 'Review' }));
        });

        test('throws INVALID_PROJECT_ID for an invalid project id', async () => {
            await expect(
                createColumn(userId, null, { name: 'Column' }, repo),
            ).rejects.toMatchObject({ code: 'INVALID_PROJECT_ID' });
        });

        test('throws PROJECT_NOT_FOUND when user has no access', async () => {
            repo.getProjectForUser.mockResolvedValue(undefined);

            await expect(
                createColumn(userId, projectId, { name: 'Column' }, repo),
            ).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
        });

        test('throws INVALID_NAME for an empty name', async () => {
            repo.getProjectForUser.mockResolvedValue({ id: projectId });

            await expect(
                createColumn(userId, projectId, { name: '   ' }, repo),
            ).rejects.toMatchObject({ code: 'INVALID_NAME' });
        });

        test('throws INVALID_ORDER_INDEX for an invalid order', async () => {
            repo.getProjectForUser.mockResolvedValue({ id: projectId });

            await expect(
                createColumn(userId, projectId, { name: 'Column', order_index: -1 }, repo),
            ).rejects.toMatchObject({ code: 'INVALID_ORDER_INDEX' });
        });
    });

    describe('updateColumn', () => {
        test('updates a column for an editor', async () => {
            repo.getColumn.mockResolvedValue({ id: 'c1', project_id: projectId });
            repo.getProjectForUser.mockResolvedValue({
                id: projectId,
                current_user_role: 'EDITOR',
            });
            repo.updateColumn.mockResolvedValue({ id: 'c1', name: 'Renamed' });

            const result = await updateColumn(
                userId,
                'c1',
                { name: '  Renamed  ' },
                repo,
            );

            expect(repo.getProjectForUser).toHaveBeenCalledWith(projectId, userId);
            expect(repo.updateColumn).toHaveBeenCalledWith('c1', { name: 'Renamed' });
            expect(result.name).toBe('Renamed');
        });

        test('throws INVALID_COLUMN_ID for an invalid id', async () => {
            await expect(
                updateColumn(userId, null, { name: 'New' }, repo),
            ).rejects.toMatchObject({ code: 'INVALID_COLUMN_ID' });
        });

        test('throws COLUMN_NOT_FOUND when column does not exist', async () => {
            repo.getColumn.mockResolvedValue(undefined);

            await expect(
                updateColumn(userId, 'missing', { name: 'New' }, repo),
            ).rejects.toMatchObject({ code: 'COLUMN_NOT_FOUND' });
        });

        test('throws COLUMN_NOT_FOUND when user has no access', async () => {
            repo.getColumn.mockResolvedValue({ id: 'c1', project_id: projectId });
            repo.getProjectForUser.mockResolvedValue(undefined);

            await expect(
                updateColumn(userId, 'c1', { name: 'New' }, repo),
            ).rejects.toMatchObject({ code: 'COLUMN_NOT_FOUND' });
        });
    });

    describe('reorderColumns', () => {
        beforeEach(() => {
            repo.getProjectForUser.mockResolvedValue({ id: projectId });
            repo.getColumnsByProject.mockResolvedValue([
                { id: 'c1', order_index: 0 },
                { id: 'c2', order_index: 1 },
            ]);
        });

        test('reorders project columns', async () => {
            const reordered = [
                { id: 'c2', order_index: 0 },
                { id: 'c1', order_index: 1 },
            ];
            repo.reorderColumns.mockResolvedValue(reordered);

            const result = await reorderColumns(userId, projectId, reordered, repo);

            expect(repo.reorderColumns).toHaveBeenCalledWith(projectId, reordered);
            expect(result).toEqual(reordered);
        });

        test('throws INVALID_COLUMNS_ARRAY for an empty list', async () => {
            await expect(
                reorderColumns(userId, projectId, [], repo),
            ).rejects.toMatchObject({ code: 'INVALID_COLUMNS_ARRAY' });
        });

        test('throws DUPLICATE_COLUMN_ID for duplicate ids', async () => {
            await expect(
                reorderColumns(userId, projectId, ['c1', 'c1'], repo),
            ).rejects.toMatchObject({ code: 'DUPLICATE_COLUMN_ID' });
        });

        test('throws COLUMN_NOT_IN_PROJECT for a foreign column', async () => {
            await expect(
                reorderColumns(userId, projectId, ['c1', 'foreign'], repo),
            ).rejects.toMatchObject({ code: 'COLUMN_NOT_IN_PROJECT' });
        });
    });

    describe('deleteColumn', () => {
        beforeEach(() => {
            repo.getColumn.mockImplementation(async id => ({
                id,
                project_id: id === 'foreign' ? 'other-project' : projectId,
            }));
            repo.getProjectForUser.mockResolvedValue({ id: projectId });
            repo.getColumnsByProject.mockResolvedValue([
                { id: 'c1' },
                { id: 'c2' },
            ]);
        });

        test('deletes an empty column', async () => {
            repo.getTasksByColumn.mockResolvedValue([]);
            repo.deleteColumn.mockResolvedValue(true);

            await expect(
                deleteColumn(userId, 'c1', {}, repo),
            ).resolves.toEqual({ id: 'c1', project_id: 'project-1' });
            expect(repo.deleteColumn).toHaveBeenCalledWith('c1');
        });

        test('throws LAST_COLUMN when it is the final column', async () => {
            repo.getColumnsByProject.mockResolvedValue([{ id: 'c1' }]);

            await expect(
                deleteColumn(userId, 'c1', {}, repo),
            ).rejects.toMatchObject({ code: 'LAST_COLUMN' });
        });

        test('throws COLUMN_NOT_EMPTY when no deletion option is provided', async () => {
            repo.getTasksByColumn.mockResolvedValue([{ id: 't1' }]);

            await expect(
                deleteColumn(userId, 'c1', {}, repo),
            ).rejects.toMatchObject({ code: 'COLUMN_NOT_EMPTY' });
        });

        test('moves tasks before deleting the column', async () => {
            repo.getTasksByColumn.mockResolvedValue([{ id: 't1' }]);
            repo.moveTasksToColumn.mockResolvedValue(1);
            repo.deleteColumn.mockResolvedValue(true);

            await deleteColumn(userId, 'c1', { moveToColumnId: 'c2' }, repo);

            expect(repo.moveTasksToColumn).toHaveBeenCalledWith('c1', 'c2');
            expect(repo.deleteColumn).toHaveBeenCalledWith('c1');
        });

        test('throws TARGET_COLUMN_NOT_IN_PROJECT for a foreign target', async () => {
            repo.getTasksByColumn.mockResolvedValue([{ id: 't1' }]);

            await expect(
                deleteColumn(userId, 'c1', { moveToColumnId: 'foreign' }, repo),
            ).rejects.toMatchObject({ code: 'TARGET_COLUMN_NOT_IN_PROJECT' });
        });
    });
});
