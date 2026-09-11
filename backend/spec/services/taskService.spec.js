const taskService = require('../../services/taskService');
const { KanbanRepository } = require('../../db/kanban');
const { MockMySQLPool } = require('../support/mockDb');
const { Migrator } = require('../../database/migrator');

describe('taskService unit tests', () => {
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

    describe('createTask', () => {
        test('creates a task defaulting to the first column (ordered by order_index)', async () => {
            const task = await taskService.createTask(
                user1.id,
                project1.id,
                { title: 'New Task', description: 'Task desc' },
                repo,
            );

            expect(task).toBeDefined();
            expect(task.id).toBeDefined();
            expect(task.title).toBe('New Task');
            expect(task.description).toBe('Task desc');
            expect(task.project_id).toBe(project1.id);
            expect(task.column_id).toBe(column1A.id);
        });

        test('creates a task in explicit columnId when provided', async () => {
            const task = await taskService.createTask(
                user1.id,
                project1.id,
                { title: 'In Prog Task', columnId: column1B.id },
                repo,
            );

            expect(task.column_id).toBe(column1B.id);
            expect(task.description).toBeNull();
        });

        test('throws PROJECT_NOT_FOUND when project does not exist or user does not own it', async () => {
            await expect(
                taskService.createTask(user1.id, 'bad-proj-id', { title: 'Test' }, repo),
            ).rejects.toThrow('Project not found');

            await expect(
                taskService.createTask(user1.id, project2.id, { title: 'Test' }, repo),
            ).rejects.toThrow('Project not found');
        });

        test('throws INVALID_PROJECT_ID when projectId is missing or invalid', async () => {
            await expect(
                taskService.createTask(user1.id, null, { title: 'Test' }, repo),
            ).rejects.toThrow('Project ID is required');
        });

        test('throws INVALID_TITLE when title is missing or empty whitespace', async () => {
            await expect(
                taskService.createTask(user1.id, project1.id, { title: '' }, repo),
            ).rejects.toThrow('Task title is required and must be non-empty');

            await expect(
                taskService.createTask(user1.id, project1.id, { title: '   ' }, repo),
            ).rejects.toThrow('Task title is required and must be non-empty');

            await expect(
                taskService.createTask(user1.id, project1.id, {}, repo),
            ).rejects.toThrow('Task title is required and must be non-empty');
        });

        test('throws INVALID_DESCRIPTION when description is not a string', async () => {
            await expect(
                taskService.createTask(user1.id, project1.id, { title: 'Test', description: 123 }, repo),
            ).rejects.toThrow('Task description must be a string if provided');
        });

        test('throws COLUMN_NOT_IN_PROJECT when columnId does not belong to project', async () => {
            await expect(
                taskService.createTask(user1.id, project1.id, { title: 'Test', columnId: column2A.id }, repo),
            ).rejects.toThrow('Specified column does not belong to this project');
        });

        test('throws NO_COLUMNS_IN_PROJECT when project has no columns', async () => {
            const emptyProj = await repo.createProject({
                name: 'No Cols',
                owner_id: user1.id,
                withDefaultColumns: false,
            });

            await expect(
                taskService.createTask(user1.id, emptyProj.id, { title: 'Test' }, repo),
            ).rejects.toThrow('Project has no columns to attach task to');
        });
    });

    describe('updateTaskStatus', () => {
        let task1;

        beforeEach(async () => {
            task1 = await repo.createTask({
                project_id: project1.id,
                column_id: column1A.id,
                title: 'Task to move',
            });
        });

        test('updates task column reference to another column in the same project', async () => {
            const updated = await taskService.updateTaskStatus(
                user1.id,
                task1.id,
                column1B.id,
                repo,
            );

            expect(updated).toBeDefined();
            expect(updated.id).toBe(task1.id);
            expect(updated.column_id).toBe(column1B.id);

            const dbTask = await repo.getTask(task1.id);
            expect(dbTask.column_id).toBe(column1B.id);
        });

        test('throws INVALID_TASK_ID or INVALID_COLUMN_ID on missing IDs', async () => {
            await expect(
                taskService.updateTaskStatus(user1.id, null, column1B.id, repo),
            ).rejects.toThrow('Task ID is required');

            await expect(
                taskService.updateTaskStatus(user1.id, task1.id, '', repo),
            ).rejects.toThrow('Column ID is required');
        });

        test('throws TASK_NOT_FOUND if task does not exist or user is not project owner', async () => {
            await expect(
                taskService.updateTaskStatus(user1.id, 'fake-task-id', column1B.id, repo),
            ).rejects.toThrow('Task not found');

            // User 2 trying to update user 1's task
            await expect(
                taskService.updateTaskStatus(user2.id, task1.id, column1B.id, repo),
            ).rejects.toThrow('Task not found');
        });

        test('throws COLUMN_NOT_FOUND if target column does not exist', async () => {
            await expect(
                taskService.updateTaskStatus(user1.id, task1.id, 'non-existent-col', repo),
            ).rejects.toThrow('Target column not found');
        });

        test('throws CROSS_PROJECT_COLUMN if target column belongs to another project', async () => {
            await expect(
                taskService.updateTaskStatus(user1.id, task1.id, column2A.id, repo),
            ).rejects.toThrow('Target column does not belong to the same project');
        });
    });

    describe('updateTask', () => {
        let task1;

        beforeEach(async () => {
            task1 = await repo.createTask({
                project_id: project1.id,
                column_id: column1A.id,
                title: 'Task to edit',
                description: 'old description',
            });
        });

        test('updates task title and description for the project owner', async () => {
            const updated = await taskService.updateTask(
                user1.id,
                task1.id,
                { title: 'Updated title', description: 'Updated description' },
                repo,
            );

            expect(updated.id).toBe(task1.id);
            expect(updated.title).toBe('Updated title');
            expect(updated.description).toBe('Updated description');

            const dbTask = await repo.getTask(task1.id);
            expect(dbTask.title).toBe('Updated title');
            expect(dbTask.description).toBe('Updated description');
        });

        test('updates only the description when title is omitted', async () => {
            const updated = await taskService.updateTask(
                user1.id,
                task1.id,
                { description: 'Only description updated' },
                repo,
            );

            expect(updated.title).toBe('Task to edit');
            expect(updated.description).toBe('Only description updated');
        });

        test('throws INVALID_TASK_ID when taskId is missing or invalid', async () => {
            await expect(
                taskService.updateTask(user1.id, null, { title: 'Updated' }, repo),
            ).rejects.toThrow('Task ID is required');
        });

        test('throws INVALID_TITLE when title is empty or missing', async () => {
            await expect(
                taskService.updateTask(user1.id, task1.id, { title: '' }, repo),
            ).rejects.toThrow('Task title is required and must be non-empty');

            await expect(
                taskService.updateTask(user1.id, task1.id, { title: '   ' }, repo),
            ).rejects.toThrow('Task title is required and must be non-empty');
        });

        test('throws INVALID_DESCRIPTION when description is not a string', async () => {
            await expect(
                taskService.updateTask(user1.id, task1.id, { title: 'Updated', description: 42 }, repo),
            ).rejects.toThrow('Task description must be a string if provided');
        });

        test('throws TASK_NOT_FOUND when task does not exist or belongs to another user', async () => {
            await expect(
                taskService.updateTask(user1.id, 'fake-task-id', { title: 'Updated' }, repo),
            ).rejects.toThrow('Task not found');

            await expect(
                taskService.updateTask(user2.id, task1.id, { title: 'Updated' }, repo),
            ).rejects.toThrow('Task not found');
        });
    });

    describe('deleteTask', () => {
        let task1;

        beforeEach(async () => {
            task1 = await repo.createTask({
                project_id: project1.id,
                column_id: column1A.id,
                title: 'Task to delete',
            });
        });

        test('deletes task from database', async () => {
            const res = await taskService.deleteTask(user1.id, task1.id, repo);
            expect(res).toBe(true);

            const dbTask = await repo.getTask(task1.id);
            expect(dbTask).toBeNull();
        });

        test('throws INVALID_TASK_ID if taskId is missing or not a string', async () => {
            await expect(
                taskService.deleteTask(user1.id, null, repo),
            ).rejects.toThrow('Task ID is required');
        });

        test('throws TASK_NOT_FOUND if task does not exist', async () => {
            await expect(
                taskService.deleteTask(user1.id, 'non-existent-task', repo),
            ).rejects.toThrow('Task not found');
        });

        test('throws TASK_NOT_FOUND if user does not own the project', async () => {
            await expect(
                taskService.deleteTask(user2.id, task1.id, repo),
            ).rejects.toThrow('Task not found');
        });
    });
});
