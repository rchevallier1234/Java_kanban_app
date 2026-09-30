const columnController = require('../../controllers/columnController');
const columnService = require('../../services/columnService');

jest.mock('../../services/columnService');
jest.mock('../../logger', () => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    getTraceContext: jest.fn(() => ({ trace_id: null, span_id: null })),
}));

describe('columnController unit tests', () => {
    let req;
    let res;

    beforeEach(() => {
        req = {
            user: { id: 'user-1' },
            params: {},
            body: {},
            query: {},
        };
        res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn().mockReturnThis(),
            send: jest.fn().mockReturnThis(),
        };
        jest.clearAllMocks();
    });

    describe('create', () => {
        test('returns 201 with created column on success', async () => {
            req.params.projectId = 'proj-1';
            req.body = { name: 'Done', order_index: 3 };
            const created = { id: 'col-1', name: 'Done', order_index: 3 };
            columnService.createColumn.mockResolvedValue(created);

            await columnController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(created);
        });

        test('returns 400 on INVALID_NAME', async () => {
            req.params.projectId = 'proj-1';
            const error = new Error('Column name is required');
            error.code = 'INVALID_NAME';
            columnService.createColumn.mockRejectedValue(error);

            await columnController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: error.message });
        });

        test('returns 404 on PROJECT_NOT_FOUND', async () => {
            req.params.projectId = 'proj-1';
            const error = new Error('Project not found');
            error.code = 'PROJECT_NOT_FOUND';
            columnService.createColumn.mockRejectedValue(error);

            await columnController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Project not found' });
        });
    });

    describe('rename', () => {
        test('returns 200 with updated column on success', async () => {
            req.params.id = 'col-1';
            req.body = { name: 'Renamed' };
            const updated = { id: 'col-1', name: 'Renamed' };
            columnService.updateColumn.mockResolvedValue(updated);

            await columnController.rename(req, res);

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(updated);
        });

        test('returns 400 if invalid payload fields', async () => {
            req.params.id = 'col-1';
            req.body = { invalidField: 'val' };

            await columnController.rename(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Only name can be updated' });
        });

        test('returns 404 on COLUMN_NOT_FOUND', async () => {
            req.params.id = 'col-1';
            req.body = { name: 'Renamed' };
            const error = new Error('Column not found');
            error.code = 'COLUMN_NOT_FOUND';
            columnService.updateColumn.mockRejectedValue(error);

            await columnController.rename(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Column not found' });
        });
    });

    describe('reorder', () => {
        test('returns 200 with reordered columns on success', async () => {
            req.params.projectId = 'proj-1';
            req.body = [{ id: 'col-1', order_index: 0 }, { id: 'col-2', order_index: 1 }];
            const columns = [{ id: 'col-1', order_index: 0 }, { id: 'col-2', order_index: 1 }];
            columnService.reorderColumns.mockResolvedValue(columns);

            await columnController.reorder(req, res);

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(columns);
        });

        test('accepts { columns: [...] } payload shape', async () => {
            req.params.projectId = 'proj-1';
            req.body = { columns: [{ id: 'col-1', order_index: 0 }] };
            columnService.reorderColumns.mockResolvedValue([{ id: 'col-1', order_index: 0 }]);

            await columnController.reorder(req, res);

            expect(res.status).toHaveBeenCalledWith(200);
        });

        test('returns 400 on invalid body shape', async () => {
            req.params.projectId = 'proj-1';
            req.body = 'not-an-array';

            await columnController.reorder(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
        });
    });

    describe('remove', () => {
        test('returns 204 on successful delete', async () => {
            req.params.id = 'col-1';
            columnService.deleteColumn.mockResolvedValue(true);

            await columnController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(204);
            expect(res.send).toHaveBeenCalled();
        });

        test('returns 400 when deleting the last column', async () => {
            req.params.id = 'col-1';

            const error = new Error(
                'Project must keep at least one column',
            );
            error.code = 'LAST_COLUMN';

            columnService.deleteColumn.mockRejectedValue(
                error,
            );

            await columnController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({
                error: error.message,
            });
        });

        test('returns 409 on COLUMN_NOT_EMPTY', async () => {
            req.params.id = 'col-1';

            const error = new Error(
                'Cannot delete non-empty column',
            );
            error.code = 'COLUMN_NOT_EMPTY';

            columnService.deleteColumn.mockRejectedValue(
                error,
            );

            await columnController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(409);
            expect(res.json).toHaveBeenCalledWith({
                error: error.message,
            });
        });

        test('returns 404 on COLUMN_NOT_FOUND', async () => {
            req.params.id = 'col-1';
            const error = new Error('Column not found');
            error.code = 'COLUMN_NOT_FOUND';
            columnService.deleteColumn.mockRejectedValue(error);

            await columnController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Column not found' });
        });
    });
});
