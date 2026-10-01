const taskController = require('../../controllers/taskController');
const taskService = require('../../services/taskService');
const { publishDomainEvent } = require('../../events/publisher');

jest.mock('../../services/taskService');
jest.mock('../../events/publisher', () => ({
    publishDomainEvent: jest.fn().mockResolvedValue(null),
}));
jest.mock('../../logger', () => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    getTraceContext: jest.fn(() => ({ trace_id: null, span_id: null })),
}));

describe('taskController unit tests', () => {
    let req;
    let res;

    beforeEach(() => {
        jest.clearAllMocks();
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

    describe('POST /api/projects/:projectId/tasks (create)', () => {
        test('returns 201 Created and created task', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { title: 'Implement endpoints', description: 'desc', columnId: 'col-1' };

            const createdTask = { id: 'task-1', title: 'Implement endpoints', column_id: 'col-1', project_id: 'proj-1' };
            taskService.createTask.mockResolvedValue(createdTask);

            await taskController.create(req, res);

            expect(taskService.createTask).toHaveBeenCalledWith('user-123', 'proj-1', {
                title: 'Implement endpoints',
                description: 'desc',
                columnId: 'col-1',
                priority: undefined,
                dueDate: undefined,
                due_date: undefined,
                assignedTo: undefined,
                assigned_to: undefined,
            });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(createdTask);
        });

        test('passes priority, dueDate, and assignedTo to taskService', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = {
                title: 'Task with metadata',
                priority: 'HIGH',
                due_date: '2026-12-31T00:00:00.000Z',
                assigned_to: 'user-456',
            };

            const createdTask = { id: 'task-2', priority: 'HIGH', due_date: '2026-12-31T00:00:00.000Z', assigned_to: 'user-456' };
            taskService.createTask.mockResolvedValue(createdTask);

            await taskController.create(req, res);

            expect(taskService.createTask).toHaveBeenCalledWith('user-123', 'proj-1', {
                title: 'Task with metadata',
                description: undefined,
                columnId: undefined,
                priority: 'HIGH',
                dueDate: undefined,
                due_date: '2026-12-31T00:00:00.000Z',
                assignedTo: undefined,
                assigned_to: 'user-456',
            });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(createdTask);
        });

        test('returns 400 Bad Request on validation errors (INVALID_TITLE, COLUMN_NOT_IN_PROJECT, INVALID_PRIORITY, etc.)', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { title: '' };

            const err = new Error('Task title is required and must be non-empty');
            err.code = 'INVALID_TITLE';
            taskService.createTask.mockRejectedValue(err);

            await taskController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Task title is required and must be non-empty' });
        });

        test('returns 404 Not Found when project is not found or not owned', async () => {
            req.params = { projectId: 'fake-proj' };
            req.body = { title: 'Valid' };

            const err = new Error('Project not found');
            err.code = 'PROJECT_NOT_FOUND';
            taskService.createTask.mockRejectedValue(err);

            await taskController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Project not found' });
        });

        test('returns 400 when assignee is not a project member', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { title: 'Assigned task', assignedTo: 'outsider-id' };

            const err = new Error('Assigned user is not a project member');
            err.code = 'ASSIGNEE_NOT_PROJECT_MEMBER';
            taskService.createTask.mockRejectedValue(err);

            await taskController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({
                error: 'Assigned user is not a project member',
            });
        });

        test('returns 500 Internal Server Error on unexpected failure', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { title: 'Crash' };

            taskService.createTask.mockRejectedValue(new Error('DB error'));

            await taskController.create(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create task' });
        });
    });

    describe('PATCH /api/tasks/:id/status (updateStatus)', () => {
        test('returns 200 OK and updated task', async () => {
            req.params = { id: 'task-1' };
            req.body = { columnId: 'col-2' };

            const updatedTask = { id: 'task-1', column_id: 'col-2', title: 'Moved Task' };
            taskService.updateTaskStatus.mockResolvedValue(updatedTask);

            await taskController.updateStatus(req, res);

            expect(taskService.updateTaskStatus).toHaveBeenCalledWith('user-123', 'task-1', 'col-2');
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(updatedTask);
        });

        test('returns 400 Bad Request on cross-project or invalid columnId', async () => {
            req.params = { id: 'task-1' };
            req.body = { columnId: 'col-foreign' };

            const err = new Error('Target column does not belong to the same project');
            err.code = 'CROSS_PROJECT_COLUMN';
            taskService.updateTaskStatus.mockRejectedValue(err);

            await taskController.updateStatus(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Target column does not belong to the same project' });
        });

        test('returns 404 Not Found when task is not found', async () => {
            req.params = { id: 'unknown-task' };
            req.body = { columnId: 'col-1' };

            const err = new Error('Task not found');
            err.code = 'TASK_NOT_FOUND';
            taskService.updateTaskStatus.mockRejectedValue(err);

            await taskController.updateStatus(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Task not found' });
        });

        test('returns 404 Not Found when target column is not found', async () => {
            req.params = { id: 'task-1' };
            req.body = { columnId: 'col-ghost' };

            const err = new Error('Target column not found');
            err.code = 'COLUMN_NOT_FOUND';
            taskService.updateTaskStatus.mockRejectedValue(err);

            await taskController.updateStatus(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Target column not found' });
        });

        test('returns 500 on unexpected error', async () => {
            req.params = { id: 'task-1' };
            req.body = { columnId: 'col-2' };

            taskService.updateTaskStatus.mockRejectedValue(new Error('Crash'));

            await taskController.updateStatus(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update task status' });
        });
    });

    describe('PATCH /api/tasks/:id (update)', () => {
        test('returns 200 OK and updated task', async () => {
            req.params = { id: 'task-1' };
            req.body = { title: 'Updated title', description: 'Updated description' };

            const updatedTask = { id: 'task-1', title: 'Updated title', description: 'Updated description' };
            taskService.updateTask.mockResolvedValue(updatedTask);

            await taskController.update(req, res);

            expect(taskService.updateTask).toHaveBeenCalledWith('user-123', 'task-1', {
                title: 'Updated title',
                description: 'Updated description',
                priority: undefined,
                dueDate: undefined,
                due_date: undefined,
                assignedTo: undefined,
                assigned_to: undefined,
            });
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(updatedTask);
        });

        test('updates priority, dueDate, and assignedTo through update', async () => {
            req.params = { id: 'task-1' };
            req.body = {
                priority: 'LOW',
                due_date: '2026-12-01T00:00:00.000Z',
                assigned_to: 'user-789',
            };

            const updatedTask = { id: 'task-1', priority: 'LOW', due_date: '2026-12-01T00:00:00.000Z', assigned_to: 'user-789' };
            taskService.updateTask.mockResolvedValue(updatedTask);

            await taskController.update(req, res);

            expect(taskService.updateTask).toHaveBeenCalledWith('user-123', 'task-1', {
                title: undefined,
                description: undefined,
                priority: 'LOW',
                dueDate: undefined,
                due_date: '2026-12-01T00:00:00.000Z',
                assignedTo: undefined,
                assigned_to: 'user-789',
            });
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(updatedTask);
        });

        test('returns 400 Bad Request when payload is empty or contains invalid keys', async () => {
            req.params = { id: 'task-1' };
            req.body = {};

            await taskController.update(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Only title, description, priority, due_date, and assigned_to can be updated' });

            req.body = { title: 'Valid', columnId: 'forbidden' };
            await taskController.update(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Only title, description, priority, due_date, and assigned_to can be updated' });
        });

        test('returns 400 Bad Request for invalid title or description', async () => {
            req.params = { id: 'task-1' };
            req.body = { title: '   ' };

            const err = new Error('Task title is required and must be non-empty');
            err.code = 'INVALID_TITLE';
            taskService.updateTask.mockRejectedValue(err);

            await taskController.update(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Task title is required and must be non-empty' });
        });

        test('returns 404 Not Found when task is not found or inaccessible', async () => {
            req.params = { id: 'ghost-task' };
            req.body = { title: 'New' };

            const err = new Error('Task not found');
            err.code = 'TASK_NOT_FOUND';
            taskService.updateTask.mockRejectedValue(err);

            await taskController.update(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Task not found' });
        });

        test('returns 400 when updated assignee is not a project member', async () => {
            req.params = { id: 'task-1' };
            req.body = { assignedTo: 'outsider-id' };

            const err = new Error('Assigned user is not a project member');
            err.code = 'ASSIGNEE_NOT_PROJECT_MEMBER';
            taskService.updateTask.mockRejectedValue(err);

            await taskController.update(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({
                error: 'Assigned user is not a project member',
            });
        });

        test('returns 500 on unexpected error', async () => {
            req.params = { id: 'task-1' };
            req.body = { title: 'Updated title' };

            taskService.updateTask.mockRejectedValue(new Error('Crash'));

            await taskController.update(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update task' });
        });
    });

    describe('DELETE /api/tasks/:id (remove)', () => {
        test('returns 204 No Content on successful deletion', async () => {
            req.params = { id: 'task-1' };
            taskService.deleteTask.mockResolvedValue(true);

            await taskController.remove(req, res);

            expect(taskService.deleteTask).toHaveBeenCalledWith('user-123', 'task-1');
            expect(res.status).toHaveBeenCalledWith(204);
            expect(res.send).toHaveBeenCalled();
        });

        test('returns 404 Not Found when task does not exist or user lacks access', async () => {
            req.params = { id: 'ghost-task' };
            const err = new Error('Task not found');
            err.code = 'TASK_NOT_FOUND';
            taskService.deleteTask.mockRejectedValue(err);

            await taskController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Task not found' });
        });

        test('returns 400 Bad Request if task ID is invalid', async () => {
            req.params = { id: '' };
            const err = new Error('Task ID is required');
            err.code = 'INVALID_TASK_ID';
            taskService.deleteTask.mockRejectedValue(err);

            await taskController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Task ID is required' });
        });

        test('returns 500 on unexpected error', async () => {
            req.params = { id: 'task-1' };
            taskService.deleteTask.mockRejectedValue(new Error('Crash'));

            await taskController.remove(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete task' });
        });
    });

    describe('domain event publishing', () => {
        const context = { socketId: 'sock-1', correlationId: 'corr-1', actorId: 'user-123' };

        beforeEach(() => {
            req.eventContext = { ...context };
        });

        test('create publishes TaskCreated with the request context', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { title: 'New' };
            const task = { id: 'task-1', project_id: 'proj-1', column_id: 'col-1', assigned_to: null };
            taskService.createTask.mockResolvedValue(task);

            await taskController.create(req, res);

            expect(publishDomainEvent).toHaveBeenCalledTimes(1);
            expect(publishDomainEvent).toHaveBeenCalledWith('TaskCreated', {
                projectId: 'proj-1',
                payload: { task },
            }, context);
        });

        test('create falls back to the route projectId and also publishes TaskAssigned', async () => {
            req.params = { projectId: 'proj-1' };
            req.body = { title: 'New', assignedTo: 'user-456' };
            const task = { id: 'task-1', column_id: 'col-1', assigned_to: 'user-456' };
            taskService.createTask.mockResolvedValue(task);

            await taskController.create(req, res);

            expect(publishDomainEvent).toHaveBeenNthCalledWith(1, 'TaskCreated', {
                projectId: 'proj-1',
                payload: { task },
            }, context);
            expect(publishDomainEvent).toHaveBeenNthCalledWith(2, 'TaskAssigned', expect.objectContaining({
                projectId: 'proj-1',
                taskId: 'task-1',
                assigneeId: 'user-456',
                assignedBy: 'user-123',
                previousAssigneeId: null,
            }), context);
        });

        test('update publishes TaskUpdated only when assignee is untouched', async () => {
            req.params = { id: 'task-1' };
            req.body = { title: 'Renamed' };
            const task = { id: 'task-1', project_id: 'proj-1', title: 'Renamed' };
            taskService.updateTask.mockResolvedValue(task);

            await taskController.update(req, res);

            expect(publishDomainEvent).toHaveBeenCalledTimes(1);
            expect(publishDomainEvent).toHaveBeenCalledWith('TaskUpdated', {
                projectId: 'proj-1',
                payload: { task },
            }, context);
        });

        test.each(['assignedTo', 'assigned_to'])('update with %s also publishes TaskAssigned', async (key) => {
            req.params = { id: 'task-1' };
            req.body = { [key]: 'user-789' };
            const task = { id: 'task-1', project_id: 'proj-1', assigned_to: 'user-789' };
            taskService.updateTask.mockResolvedValue(task);

            await taskController.update(req, res);

            expect(publishDomainEvent).toHaveBeenCalledTimes(2);
            expect(publishDomainEvent).toHaveBeenLastCalledWith('TaskAssigned', {
                projectId: 'proj-1',
                payload: { task },
                taskId: 'task-1',
                assigneeId: 'user-789',
                assignedBy: 'user-123',
                previousAssigneeId: null,
            }, context);
        });

        test('updateStatus publishes TaskMoved', async () => {
            req.params = { id: 'task-1' };
            req.body = { columnId: 'col-2' };
            const task = { id: 'task-1', project_id: 'proj-1', column_id: 'col-2' };
            taskService.updateTaskStatus.mockResolvedValue(task);

            await taskController.updateStatus(req, res);

            expect(publishDomainEvent).toHaveBeenCalledWith('TaskMoved', {
                projectId: 'proj-1',
                payload: { task },
            }, context);
        });

        test('remove publishes TaskDeleted with the deleted task project', async () => {
            req.params = { id: 'task-1' };
            taskService.deleteTask.mockResolvedValue({ id: 'task-1', project_id: 'proj-1' });

            await taskController.remove(req, res);

            expect(publishDomainEvent).toHaveBeenCalledWith('TaskDeleted', {
                projectId: 'proj-1',
                payload: { taskId: 'task-1' },
            }, context);
        });

        test('builds a context from headers when the middleware did not run', async () => {
            delete req.eventContext;
            req.headers = { 'x-socket-id': 'sock-2', 'x-correlation-id': 'corr-2' };
            req.params = { id: 'task-1' };
            req.body = { columnId: 'col-2' };
            taskService.updateTaskStatus.mockResolvedValue({ id: 'task-1', project_id: 'proj-1' });

            await taskController.updateStatus(req, res);

            expect(publishDomainEvent).toHaveBeenCalledWith('TaskMoved', expect.any(Object), {
                socketId: 'sock-2',
                correlationId: 'corr-2',
                actorId: 'user-123',
            });
        });

        test('does not wait for the publisher before responding', async () => {
            publishDomainEvent.mockReturnValueOnce(new Promise(() => {}));
            req.params = { id: 'task-1' };
            req.body = { columnId: 'col-2' };
            taskService.updateTaskStatus.mockResolvedValue({ id: 'task-1', project_id: 'proj-1' });

            await taskController.updateStatus(req, res);

            expect(res.status).toHaveBeenCalledWith(200);
        });

        const error = (code) => Object.assign(new Error(code || 'Crash'), code ? { code } : {});

        test.each([
            ['create', 'createTask', { params: { projectId: 'proj-1' }, body: { title: '' } }, error('INVALID_TITLE'), 400],
            ['create', 'createTask', { params: { projectId: 'proj-1' }, body: { title: 'x' } }, error('PROJECT_NOT_FOUND'), 404],
            ['create', 'createTask', { params: { projectId: 'proj-1' }, body: { title: 'x' } }, error(), 500],
            ['update', 'updateTask', { params: { id: 'task-1' }, body: { title: ' ' } }, error('INVALID_TITLE'), 400],
            ['update', 'updateTask', { params: { id: 'task-1' }, body: { assignedTo: 'u' } }, error('TASK_NOT_FOUND'), 404],
            ['update', 'updateTask', { params: { id: 'task-1' }, body: { title: 'x' } }, error(), 500],
            ['updateStatus', 'updateTaskStatus', { params: { id: 'task-1' }, body: { columnId: 'c' } }, error('CROSS_PROJECT_COLUMN'), 400],
            ['updateStatus', 'updateTaskStatus', { params: { id: 'task-1' }, body: { columnId: 'c' } }, error('COLUMN_NOT_FOUND'), 404],
            ['updateStatus', 'updateTaskStatus', { params: { id: 'task-1' }, body: { columnId: 'c' } }, error(), 500],
            ['remove', 'deleteTask', { params: { id: 'task-1' } }, error('INVALID_TASK_ID'), 400],
            ['remove', 'deleteTask', { params: { id: 'task-1' } }, error('TASK_NOT_FOUND'), 404],
            ['remove', 'deleteTask', { params: { id: 'task-1' } }, error(), 500],
        ])('%s does not publish when %s rejects (case %#)', async (action, method, overrides, failure, status) => {
            Object.assign(req, overrides);
            taskService[method].mockRejectedValue(failure);

            await taskController[action](req, res);

            expect(res.status).toHaveBeenCalledWith(status);
            expect(publishDomainEvent).not.toHaveBeenCalled();
        });

        test('update does not publish when the body is rejected', async () => {
            req.params = { id: 'task-1' };
            req.body = { columnId: 'forbidden' };

            await taskController.update(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(taskService.updateTask).not.toHaveBeenCalled();
            expect(publishDomainEvent).not.toHaveBeenCalled();
        });
    });
});
