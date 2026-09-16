const columnController = require('../../controllers/columnController');
const columnService = require('../../services/columnService');

jest.mock('../../services/columnService');

describe('columnController unit tests', () => {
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
            send: jest.fn().mockReturnThis(),
        };
    });

    afterEach(() => {
        console.error = originalConsoleError;
    });

    describe('POST /api/projects/:projectId/columns (create)', () => {
        test('returns 201 Created and created column', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { name: 'Review' };

            const createdColumn = { id: 'col-1', name: 'Review', project_id: 'proj-1', order_index: 2 };
            columnService.createColumn.mockResolvedValue(createdColumn);

            await columnController.create(req, res);

            expect(columnService.createColumn).toHaveBeenCalledWith('user-123', 'proj-1', { name: 'Review' });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(createdColumn);
        });

        test('returns 400 Bad Request on validation errors', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { name: '' };

            const err = new Error('Column name is required and must be non-empty');
            err.code = 'INVALID_NAME';
            columnService.createColumn.mockRejectedValue(err);

            await columnController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Column name is required and must be non-empty' });
        });

        test('returns 404 Not Found when project is not found or not owned', async () => {
            req.params = { projectId: 'fake-proj' };
            req.body = { name: 'Review' };

            const err = new Error('Project not found');
            err.code = 'PROJECT_NOT_FOUND';
            columnService.createColumn.mockRejectedValue(err);

            await columnController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Project not found' });
        });

        test('returns 500 Internal Server Error on unexpected failure', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { name: 'Review' };

            columnService.createColumn.mockRejectedValue(new Error('DB error'));

            await columnController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create column' });
        });
    });

    describe('PATCH /api/columns/:id (rename)', () => {
        test('returns 200 OK and updated column', async () => {
            req.params = { id: 'col-1' };
            req.body = { name: 'Backlog' };

            const updatedColumn = { id: 'col-1', name: 'Backlog' };
            columnService.renameColumn.mockResolvedValue(updatedColumn);

            await columnController.rename(req, res);

            expect(columnService.renameColumn).toHaveBeenCalledWith('user-123', 'col-1', 'Backlog');
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(updatedColumn);
        });

        test('returns 400 Bad Request for invalid name', async () => {
            req.params = { id: 'col-1' };
            req.body = { name: '   ' };

            const err = new Error('Column name is required and must be non-empty');
            err.code = 'INVALID_NAME';
            columnService.renameColumn.mockRejectedValue(err);

            await columnController.rename(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Column name is required and must be non-empty' });
        });

        test('returns 404 Not Found when column does not exist or is not owned', async () => {
            req.params = { id: 'ghost-col' };
            req.body = { name: 'Backlog' };

            const err = new Error('Column not found');
            err.code = 'COLUMN_NOT_FOUND';
            columnService.renameColumn.mockRejectedValue(err);

            await columnController.rename(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Column not found' });
        });

        test('returns 500 on unexpected error', async () => {
            req.params = { id: 'col-1' };
            req.body = { name: 'Backlog' };

            columnService.renameColumn.mockRejectedValue(new Error('Crash'));

            await columnController.rename(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to rename column' });
        });
    });

    describe('DELETE /api/columns/:id (remove)', () => {
        test('returns 204 No Content on successful deletion', async () => {
            req.params = { id: 'col-1' };
            columnService.deleteColumn.mockResolvedValue(true);

            await columnController.remove(req, res);

            expect(columnService.deleteColumn).toHaveBeenCalledWith('user-123', 'col-1');
            expect(res.status).toHaveBeenCalledWith(204);
            expect(res.send).toHaveBeenCalled();
        });

        test('returns 404 Not Found when column does not exist or is not owned', async () => {
            req.params = { id: 'ghost-col' };
            const err = new Error('Column not found');
            err.code = 'COLUMN_NOT_FOUND';
            columnService.deleteColumn.mockRejectedValue(err);

            await columnController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Column not found' });
        });

        test('returns 409 Conflict when column still has tasks', async () => {
            req.params = { id: 'col-1' };
            const err = new Error('Column must be empty before it can be deleted');
            err.code = 'COLUMN_NOT_EMPTY';
            columnService.deleteColumn.mockRejectedValue(err);

            await columnController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(409);
            expect(res.json).toHaveBeenCalledWith({ error: 'Column must be empty before it can be deleted' });
        });

        test('returns 400 Bad Request when it is the last column of the project', async () => {
            req.params = { id: 'col-1' };
            const err = new Error('Project must keep at least one column');
            err.code = 'LAST_COLUMN';
            columnService.deleteColumn.mockRejectedValue(err);

            await columnController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Project must keep at least one column' });
        });

        test('returns 500 on unexpected error', async () => {
            req.params = { id: 'col-1' };
            columnService.deleteColumn.mockRejectedValue(new Error('Crash'));

            await columnController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete column' });
        });
    });

    describe('PATCH /api/projects/:projectId/columns/reorder (reorder)', () => {
        test('returns 200 OK and reordered columns', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { columnIds: ['col-2', 'col-1'] };

            const reordered = [{ id: 'col-2', order_index: 0 }, { id: 'col-1', order_index: 1 }];
            columnService.reorderColumns.mockResolvedValue(reordered);

            await columnController.reorder(req, res);

            expect(columnService.reorderColumns).toHaveBeenCalledWith('user-123', 'proj-1', ['col-2', 'col-1']);
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(reordered);
        });

        test('returns 400 Bad Request when column order mismatches project columns', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { columnIds: ['col-1'] };

            const err = new Error("Column order must contain exactly the project's existing columns");
            err.code = 'COLUMN_ORDER_MISMATCH';
            columnService.reorderColumns.mockRejectedValue(err);

            await columnController.reorder(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: "Column order must contain exactly the project's existing columns" });
        });

        test('returns 404 Not Found when project is not found or not owned', async () => {
            req.params = { projectId: 'fake-proj' };
            req.body = { columnIds: ['col-1'] };

            const err = new Error('Project not found');
            err.code = 'PROJECT_NOT_FOUND';
            columnService.reorderColumns.mockRejectedValue(err);

            await columnController.reorder(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Project not found' });
        });

        test('returns 500 on unexpected error', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { columnIds: ['col-1'] };

            columnService.reorderColumns.mockRejectedValue(new Error('Crash'));

            await columnController.reorder(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to reorder columns' });
        });
    });
});
