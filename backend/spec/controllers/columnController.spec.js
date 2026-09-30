const columnController = require('../../controllers/columnController');
const columnService = require('../../services/columnService');
const { publishDomainEvent } = require('../../events/publisher');

jest.mock('../../services/columnService');
jest.mock('../../events/publisher', () => ({
    publishDomainEvent: jest.fn().mockResolvedValue(null),
}));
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

    describe('domain event publishing', () => {
        const context = { socketId: 'sock-1', correlationId: 'corr-1', actorId: 'user-1' };

        beforeEach(() => {
            req.eventContext = { ...context };
        });

        test('create publishes ColumnCreated', async () => {
            req.params.projectId = 'project-1';
            req.body = { name: 'Review' };
            const column = { id: 'column-1', project_id: 'project-1', name: 'Review' };
            columnService.createColumn.mockResolvedValue(column);

            await columnController.create(req, res);

            expect(publishDomainEvent).toHaveBeenCalledWith('ColumnCreated', {
                projectId: 'project-1',
                payload: { column },
            }, context);
        });

        test('create falls back to the route projectId', async () => {
            req.params.projectId = 'project-1';
            req.body = { name: 'Review' };
            columnService.createColumn.mockResolvedValue({ id: 'column-1', name: 'Review' });

            await columnController.create(req, res);

            expect(publishDomainEvent).toHaveBeenCalledWith('ColumnCreated', expect.objectContaining({
                projectId: 'project-1',
            }), context);
        });

        test('rename publishes ColumnRenamed', async () => {
            req.params.id = 'column-1';
            req.body = { name: 'Renamed' };
            const column = { id: 'column-1', project_id: 'project-1', name: 'Renamed' };
            columnService.updateColumn.mockResolvedValue(column);

            await columnController.rename(req, res);

            expect(publishDomainEvent).toHaveBeenCalledWith('ColumnRenamed', {
                projectId: 'project-1',
                payload: { column },
            }, context);
        });

        test('reorder publishes ColumnsReordered with the new order', async () => {
            req.params.projectId = 'project-1';
            const columns = [{ id: 'c2', order_index: 0 }, { id: 'c1', order_index: 1 }];
            req.body = columns;
            columnService.reorderColumns.mockResolvedValue(columns);

            await columnController.reorder(req, res);

            expect(publishDomainEvent).toHaveBeenCalledWith('ColumnsReordered', {
                projectId: 'project-1',
                payload: { columns },
            }, context);
        });

        test('remove publishes ColumnDeleted with the deleted column project', async () => {
            req.params.id = 'column-1';
            columnService.deleteColumn.mockResolvedValue({ id: 'column-1', project_id: 'project-1' });

            await columnController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(204);
            expect(publishDomainEvent).toHaveBeenCalledWith('ColumnDeleted', {
                projectId: 'project-1',
                payload: { columnId: 'column-1' },
            }, context);
        });

        const error = (code) => Object.assign(new Error(code || 'Crash'), code ? { code } : {});

        test.each([
            ['create', 'createColumn', error('INVALID_NAME'), 400],
            ['create', 'createColumn', error('PROJECT_NOT_FOUND'), 404],
            ['create', 'createColumn', error(), 500],
            ['rename', 'updateColumn', error('INVALID_NAME'), 400],
            ['rename', 'updateColumn', error('COLUMN_NOT_FOUND'), 404],
            ['rename', 'updateColumn', error(), 500],
            ['reorder', 'reorderColumns', error('COLUMN_ORDER_MISMATCH'), 400],
            ['reorder', 'reorderColumns', error('PROJECT_NOT_FOUND'), 404],
            ['reorder', 'reorderColumns', error(), 500],
            ['remove', 'deleteColumn', error('LAST_COLUMN'), 400],
            ['remove', 'deleteColumn', error('COLUMN_NOT_FOUND'), 404],
            ['remove', 'deleteColumn', error('COLUMN_NOT_EMPTY'), 409],
            ['remove', 'deleteColumn', error(), 500],
        ])('%s does not publish when %s rejects (case %#)', async (action, method, failure, status) => {
            req.params = { projectId: 'project-1', id: 'column-1' };
            req.body = action === 'reorder' ? [{ id: 'c1', order_index: 0 }] : { name: 'Name' };
            columnService[method].mockRejectedValue(failure);

            await columnController[action](req, res);

            expect(res.status).toHaveBeenCalledWith(status);
            expect(publishDomainEvent).not.toHaveBeenCalled();
        });

        test.each([
            ['rename', { order_index: 2 }],
            ['reorder', { nope: true }],
        ])('%s does not publish when the body is rejected', async (action, body) => {
            req.params = { projectId: 'project-1', id: 'column-1' };
            req.body = body;

            await columnController[action](req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(publishDomainEvent).not.toHaveBeenCalled();
        });
    });
});
