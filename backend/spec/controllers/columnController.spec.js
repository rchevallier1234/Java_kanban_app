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
        jest.clearAllMocks();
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
    });

    test('create returns 201', async () => {
        req.params.projectId = 'project-1';
        req.body = { name: 'Review', order_index: 3 };
        const column = { id: 'column-1', name: 'Review', order_index: 3 };
        columnService.createColumn.mockResolvedValue(column);

        await columnController.create(req, res);

        expect(columnService.createColumn).toHaveBeenCalledWith(
            'user-1',
            'project-1',
            { name: 'Review', order_index: 3 },
        );
        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json).toHaveBeenCalledWith(column);
    });

    test.each(['INVALID_PROJECT_ID', 'INVALID_NAME', 'INVALID_ORDER_INDEX'])(
        'create returns 400 for %s',
        async code => {
            const error = new Error('Invalid column');
            error.code = code;
            columnService.createColumn.mockRejectedValue(error);

            await columnController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: error.message });
        },
    );

    test('create returns 404 when project is inaccessible', async () => {
        const error = new Error('Project not found');
        error.code = 'PROJECT_NOT_FOUND';
        columnService.createColumn.mockRejectedValue(error);

        await columnController.create(req, res);

        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith({ error: 'Project not found' });
    });

    test('rename returns 200', async () => {
        req.params.id = 'column-1';
        req.body = { name: 'Renamed' };
        const column = { id: 'column-1', name: 'Renamed' };
        columnService.updateColumn.mockResolvedValue(column);

        await columnController.rename(req, res);

        expect(columnService.updateColumn).toHaveBeenCalledWith(
            'user-1',
            'column-1',
            { name: 'Renamed' },
        );
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(column);
    });

    test('rename rejects unsupported fields', async () => {
        req.params.id = 'column-1';
        req.body = { order_index: 2 };

        await columnController.rename(req, res);

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({ error: 'Only name can be updated' });
    });

    test('reorder accepts a columns property', async () => {
        req.params.projectId = 'project-1';
        req.body = { columns: [{ id: 'c1', order_index: 0 }] };
        columnService.reorderColumns.mockResolvedValue(req.body.columns);

        await columnController.reorder(req, res);

        expect(columnService.reorderColumns).toHaveBeenCalledWith(
            'user-1',
            'project-1',
            req.body.columns,
        );
        expect(res.status).toHaveBeenCalledWith(200);
    });

    test('remove returns 204', async () => {
        req.params.id = 'column-1';
        columnService.deleteColumn.mockResolvedValue(true);

        await columnController.remove(req, res);

        expect(columnService.deleteColumn).toHaveBeenCalledWith(
            'user-1',
            'column-1',
            { moveToColumnId: undefined, cascade: false },
        );
        expect(res.status).toHaveBeenCalledWith(204);
        expect(res.send).toHaveBeenCalled();
    });

    test('remove returns 400 for LAST_COLUMN', async () => {
        const error = new Error('Project must keep at least one column');
        error.code = 'LAST_COLUMN';
        columnService.deleteColumn.mockRejectedValue(error);

        await columnController.remove(req, res);

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({ error: error.message });
    });

    test('remove returns 409 for COLUMN_NOT_EMPTY', async () => {
        const error = new Error('Cannot delete non-empty column');
        error.code = 'COLUMN_NOT_EMPTY';
        columnService.deleteColumn.mockRejectedValue(error);

        await columnController.remove(req, res);

        expect(res.status).toHaveBeenCalledWith(409);
        expect(res.json).toHaveBeenCalledWith({ error: error.message });
    });
});
