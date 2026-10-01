const taskService = require('../../services/taskService');

describe('taskService unit tests', () => {
    const ownerId = 'owner-1';
    const editorId = 'editor-1';
    const outsiderId = 'outsider-1';
    const projectId = 'project-1';
    const columnId = 'column-1';
    let repo;

    beforeEach(() => {
        repo = {
            getProjectForUser: jest.fn(),
            getProject: jest.fn(),
            getUser: jest.fn(),
            getColumnsByProject: jest.fn(),
            getColumn: jest.fn(),
            getTask: jest.fn(),
            createTask: jest.fn(),
            updateTask: jest.fn(),
            updateTaskColumn: jest.fn(),
            deleteTask: jest.fn(),
        };
    });

    function allowProjectAccess(userId, role = 'OWNER') {
        repo.getProjectForUser.mockImplementation(async (requestedProjectId, requestedUserId) => {
            if (requestedProjectId !== projectId || requestedUserId !== userId) {
                return undefined;
            }

            return {
                id: projectId,
                owner_id: ownerId,
                current_user_role: role,
            };
        });
    }

    describe('createTask', () => {
        beforeEach(() => {
            allowProjectAccess(ownerId);
            repo.getColumnsByProject.mockResolvedValue([
                { id: columnId, project_id: projectId, order_index: 0 },
            ]);
            repo.createTask.mockImplementation(async task => ({ id: 'task-1', ...task }));
        });

        test('creates a task in the first project column', async () => {
            const result = await taskService.createTask(
                ownerId,
                projectId,
                { title: '  New task  ', description: '  Details  ' },
                repo,
            );

            expect(repo.createTask).toHaveBeenCalledWith({
                project_id: projectId,
                column_id: columnId,
                title: 'New task',
                description: 'Details',
                priority: 'MEDIUM',
                due_date: null,
                assigned_to: null,
            });
            expect(result.id).toBe('task-1');
        });

        test('allows an editor to create a task', async () => {
            allowProjectAccess(editorId, 'EDITOR');

            await expect(
                taskService.createTask(editorId, projectId, { title: 'Editor task' }, repo),
            ).resolves.toEqual(expect.objectContaining({ title: 'Editor task' }));
        });

        test('rejects a user without project access', async () => {
            repo.getProjectForUser.mockResolvedValue(undefined);

            await expect(
                taskService.createTask(outsiderId, projectId, { title: 'Task' }, repo),
            ).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
        });

        test('assigns a task to a project member', async () => {
            repo.getUser.mockResolvedValue({ id: editorId, email: 'editor@example.com' });
            repo.getProjectForUser.mockImplementation(async (requestedProjectId, requestedUserId) => {
                if (requestedProjectId !== projectId) return undefined;
                if (requestedUserId === ownerId) return { id: projectId, current_user_role: 'OWNER' };
                if (requestedUserId === editorId) return { id: projectId, current_user_role: 'EDITOR' };
                return undefined;
            });

            const result = await taskService.createTask(
                ownerId,
                projectId,
                { title: 'Assigned task', assignedTo: editorId },
                repo,
            );

            expect(result.assigned_to).toBe(editorId);
        });

        test('throws ASSIGNEE_NOT_PROJECT_MEMBER for an outsider', async () => {
            repo.getUser.mockResolvedValue({ id: outsiderId });
            repo.getProjectForUser.mockImplementation(async (requestedProjectId, requestedUserId) => {
                if (requestedProjectId === projectId && requestedUserId === ownerId) {
                    return { id: projectId, current_user_role: 'OWNER' };
                }
                return undefined;
            });

            await expect(
                taskService.createTask(
                    ownerId,
                    projectId,
                    { title: 'Task', assignedTo: outsiderId },
                    repo,
                ),
            ).rejects.toMatchObject({ code: 'ASSIGNEE_NOT_PROJECT_MEMBER' });
        });

        test('throws USER_NOT_FOUND for an unknown assignee', async () => {
            repo.getUser.mockResolvedValue(undefined);

            await expect(
                taskService.createTask(
                    ownerId,
                    projectId,
                    { title: 'Task', assignedTo: 'missing-user' },
                    repo,
                ),
            ).rejects.toMatchObject({ code: 'USER_NOT_FOUND' });
        });

        test.each([
            [{ title: '' }, 'INVALID_TITLE'],
            [{ title: 'Task', description: 42 }, 'INVALID_DESCRIPTION'],
            [{ title: 'Task', priority: 'INVALID' }, 'INVALID_PRIORITY'],
            [{ title: 'Task', dueDate: 'invalid-date' }, 'INVALID_DUE_DATE'],
        ])('validates task payload %#', async (payload, code) => {
            await expect(
                taskService.createTask(ownerId, projectId, payload, repo),
            ).rejects.toMatchObject({ code });
        });
    });

    describe('updateTaskStatus', () => {
        beforeEach(() => {
            repo.getTask.mockResolvedValue({
                id: 'task-1',
                project_id: projectId,
                column_id: columnId,
            });
            repo.getColumn.mockResolvedValue({
                id: 'column-2',
                project_id: projectId,
            });
            repo.updateTaskColumn.mockResolvedValue({
                id: 'task-1',
                project_id: projectId,
                column_id: 'column-2',
            });
        });

        test('allows an editor to move a task', async () => {
            allowProjectAccess(editorId, 'EDITOR');

            const result = await taskService.updateTaskStatus(
                editorId,
                'task-1',
                'column-2',
                repo,
            );

            expect(repo.updateTaskColumn).toHaveBeenCalledWith('task-1', 'column-2');
            expect(result.column_id).toBe('column-2');
        });

        test('rejects an outsider', async () => {
            repo.getProjectForUser.mockResolvedValue(undefined);

            await expect(
                taskService.updateTaskStatus(outsiderId, 'task-1', 'column-2', repo),
            ).rejects.toMatchObject({ code: 'TASK_NOT_FOUND' });
        });

        test('rejects a column from another project', async () => {
            allowProjectAccess(ownerId);
            repo.getColumn.mockResolvedValue({ id: 'foreign', project_id: 'other-project' });

            await expect(
                taskService.updateTaskStatus(ownerId, 'task-1', 'foreign', repo),
            ).rejects.toMatchObject({ code: 'CROSS_PROJECT_COLUMN' });
        });
    });

    describe('updateTask', () => {
        beforeEach(() => {
            repo.getTask.mockResolvedValue({ id: 'task-1', project_id: projectId });
            repo.updateTask.mockImplementation(async (id, fields) => ({ id, ...fields }));
        });

        test('allows an editor to update a task', async () => {
            allowProjectAccess(editorId, 'EDITOR');

            const result = await taskService.updateTask(
                editorId,
                'task-1',
                { title: '  Updated  ', description: '  Details  ' },
                repo,
            );

            expect(repo.updateTask).toHaveBeenCalledWith('task-1', {
                title: 'Updated',
                description: 'Details',
            });
            expect(result.title).toBe('Updated');
        });

        test('allows assignment to a member', async () => {
            repo.getUser.mockResolvedValue({ id: editorId });
            repo.getProjectForUser.mockImplementation(async (requestedProjectId, requestedUserId) => {
                if (requestedProjectId !== projectId) return undefined;
                if ([ownerId, editorId].includes(requestedUserId)) return { id: projectId };
                return undefined;
            });

            const result = await taskService.updateTask(
                ownerId,
                'task-1',
                { assignedTo: editorId },
                repo,
            );

            expect(result.assigned_to).toBe(editorId);
        });

        test('rejects assignment to an outsider', async () => {
            repo.getUser.mockResolvedValue({ id: outsiderId });
            repo.getProjectForUser.mockImplementation(async (requestedProjectId, requestedUserId) => {
                if (requestedProjectId === projectId && requestedUserId === ownerId) return { id: projectId };
                return undefined;
            });

            await expect(
                taskService.updateTask(ownerId, 'task-1', { assignedTo: outsiderId }, repo),
            ).rejects.toMatchObject({ code: 'ASSIGNEE_NOT_PROJECT_MEMBER' });
        });
    });

    describe('deleteTask', () => {
        beforeEach(() => {
            repo.getTask.mockResolvedValue({ id: 'task-1', project_id: projectId });
            repo.deleteTask.mockResolvedValue(true);
        });

        test('allows an editor to delete a task', async () => {
            allowProjectAccess(editorId, 'EDITOR');

            await expect(
                taskService.deleteTask(editorId, 'task-1', repo),
            ).resolves.toEqual({ id: 'task-1', project_id: projectId });
            expect(repo.deleteTask).toHaveBeenCalledWith('task-1');
        });

        test('rejects an outsider', async () => {
            repo.getProjectForUser.mockResolvedValue(undefined);

            await expect(
                taskService.deleteTask(outsiderId, 'task-1', repo),
            ).rejects.toMatchObject({ code: 'TASK_NOT_FOUND' });
        });
    });
});
