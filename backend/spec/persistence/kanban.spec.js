const { Migrator } = require('../../database/migrator');
const { KanbanRepository, DEFAULT_COLUMNS } = require('../../db/kanban');
const { MockMySQLPool } = require('../support/mockDb');

describe('KanbanRepository (MySQL)', () => {
    let db;
    let repo;

    beforeEach(async () => {
        db = new MockMySQLPool();
        const migrator = new Migrator(db);
        await migrator.up();
        repo = new KanbanRepository(db);
    });

    describe('User operations', () => {
        test('creates and retrieves a user (happy path)', async () => {
            const user = await repo.createUser({
                email: 'alice@example.com',
                password_hash: 'hashedpassword123',
            });

            expect(user).toBeDefined();
            expect(user.id).toBeDefined();
            expect(user.email).toBe('alice@example.com');
            expect(user.created_at).toBeDefined();

            const fetched = await repo.getUser(user.id);
            expect(fetched).toEqual(user);
        });

        test('throws error when creating user with missing email (error case)', async () => {
            await expect(repo.createUser({ email: '' })).rejects.toThrow('Email is required');
        });

        test('returns null when getting non-existent user (edge case)', async () => {
            const result = await repo.getUser('non-existent-user-id');
            expect(result).toBeNull();
        });
    });

    describe('Project operations and default columns', () => {
        let user;

        beforeEach(async () => {
            user = await repo.createUser({
                email: 'owner@example.com',
                password_hash: 'hash',
            });
        });

        test('creates project with default columns To Do, In Progress, Done (happy path)', async () => {
            const project = await repo.createProject({
                name: 'Main Kanban Board',
                description: 'Project tracking board',
                owner_id: user.id,
            });

            expect(project).toBeDefined();
            expect(project.id).toBeDefined();
            expect(project.name).toBe('Main Kanban Board');
            expect(project.description).toBe('Project tracking board');
            expect(project.owner_id).toBe(user.id);

            const columns = await repo.getColumnsByProject(project.id);
            expect(columns).toHaveLength(3);
            expect(columns.map(c => c.name)).toEqual(DEFAULT_COLUMNS);
            expect(columns[0].order_index).toBe(0);
            expect(columns[1].order_index).toBe(1);
            expect(columns[2].order_index).toBe(2);
        });

        test('creates project without default columns when withDefaultColumns is false', async () => {
            const project = await repo.createProject({
                name: 'Empty Board',
                owner_id: user.id,
                withDefaultColumns: false,
            });

            const columns = await repo.getColumnsByProject(project.id);
            expect(columns).toEqual([]);
        });

        test('retrieves projects by owner_id', async () => {
            await repo.createProject({ name: 'Board 1', owner_id: user.id });
            await repo.createProject({ name: 'Board 2', owner_id: user.id });

            const projects = await repo.getProjectsByOwner(user.id);
            expect(projects).toHaveLength(2);
            expect(projects.map(p => p.name)).toEqual(['Board 1', 'Board 2']);
        });

        test('throws error when creating project with missing required fields (error case)', async () => {
            await expect(repo.createProject({ owner_id: user.id })).rejects.toThrow(
                'Project name is required',
            );
            await expect(repo.createProject({ name: 'No Owner' })).rejects.toThrow(
                'Project owner_id is required',
            );
        });

        test('throws foreign key error when owner_id does not exist (error case)', async () => {
            await expect(
                repo.createProject({
                    name: 'Orphan Project',
                    owner_id: 'non-existent-user-id',
                }),
            ).rejects.toThrow(/foreign key constraint fails/);
        });

        test('returns null when project does not exist (edge case)', async () => {
            const project = await repo.getProject('non-existent-project-id');
            expect(project).toBeNull();
        });

        test('returns false when deleting non-existent project (edge case)', async () => {
            const deleted = await repo.deleteProject('non-existent-project-id');
            expect(deleted).toBe(false);
        });
    });

    describe('Column operations', () => {
        let user;
        let project;

        beforeEach(async () => {
            user = await repo.createUser({ email: 'col@example.com' });
            project = await repo.createProject({
                name: 'Column Test Project',
                owner_id: user.id,
                withDefaultColumns: false,
            });
        });

        test('creates and retrieves a column (happy path)', async () => {
            const column = await repo.createColumn({
                project_id: project.id,
                name: 'Review',
                order_index: 3,
            });

            expect(column).toBeDefined();
            expect(column.id).toBeDefined();
            expect(column.project_id).toBe(project.id);
            expect(column.name).toBe('Review');
            expect(column.order_index).toBe(3);

            const fetched = await repo.getColumn(column.id);
            expect(fetched).toEqual(column);
        });

        test('throws error when project_id or name is missing (error case)', async () => {
            await expect(repo.createColumn({ name: 'Col' })).rejects.toThrow(
                'Column project_id is required',
            );
            await expect(repo.createColumn({ project_id: project.id })).rejects.toThrow(
                'Column name is required',
            );
        });

        test('throws foreign key error when project_id does not exist (error case)', async () => {
            await expect(
                repo.createColumn({
                    project_id: 'non-existent-proj',
                    name: 'Test',
                }),
            ).rejects.toThrow(/foreign key constraint fails/);
        });

        test('returns null when getting non-existent column (edge case)', async () => {
            const col = await repo.getColumn('non-existent-col');
            expect(col).toBeNull();
        });

        test('returns false when deleting non-existent column (edge case)', async () => {
            const deleted = await repo.deleteColumn('non-existent-col');
            expect(deleted).toBe(false);
        });
    });

    describe('Task operations', () => {
        let user;
        let project;
        let column;

        beforeEach(async () => {
            user = await repo.createUser({ email: 'task@example.com' });
            project = await repo.createProject({
                name: 'Task Test Project',
                owner_id: user.id,
                withDefaultColumns: false,
            });
            column = await repo.createColumn({
                project_id: project.id,
                name: 'To Do',
                order_index: 0,
            });
        });

        test('creates and retrieves a task (happy path)', async () => {
            const task = await repo.createTask({
                column_id: column.id,
                project_id: project.id,
                title: 'Write documentation',
                description: 'Document database structure',
            });

            expect(task).toBeDefined();
            expect(task.id).toBeDefined();
            expect(task.column_id).toBe(column.id);
            expect(task.project_id).toBe(project.id);
            expect(task.title).toBe('Write documentation');
            expect(task.description).toBe('Document database structure');

            const fetched = await repo.getTask(task.id);
            expect(fetched).toEqual(task);

            const columnTasks = await repo.getTasksByColumn(column.id);
            expect(columnTasks).toHaveLength(1);
            expect(columnTasks[0].id).toBe(task.id);

            const projectTasks = await repo.getTasksByProject(project.id);
            expect(projectTasks).toHaveLength(1);
            expect(projectTasks[0].id).toBe(task.id);
        });

        test('throws error when required fields are missing (error case)', async () => {
            await expect(
                repo.createTask({ project_id: project.id, title: 'No Col' }),
            ).rejects.toThrow('Task column_id is required');
            await expect(
                repo.createTask({ column_id: column.id, title: 'No Proj' }),
            ).rejects.toThrow('Task project_id is required');
            await expect(
                repo.createTask({ column_id: column.id, project_id: project.id }),
            ).rejects.toThrow('Task title is required');
        });

        test('throws foreign key error when column_id or project_id does not exist (error case)', async () => {
            await expect(
                repo.createTask({
                    column_id: 'bad-col',
                    project_id: project.id,
                    title: 'Bad Col',
                }),
            ).rejects.toThrow(/foreign key constraint fails/);

            await expect(
                repo.createTask({
                    column_id: column.id,
                    project_id: 'bad-proj',
                    title: 'Bad Proj',
                }),
            ).rejects.toThrow(/foreign key constraint fails/);
        });

        test('creates and retrieves a task with priority, due_date, and assigned_to', async () => {
            const dueDate = '2026-12-31T23:59:59.000Z';
            const task = await repo.createTask({
                column_id: column.id,
                project_id: project.id,
                title: 'Assigned Task',
                description: 'Full details',
                priority: 'URGENT',
                due_date: dueDate,
                assigned_to: user.id,
            });

            expect(task).toBeDefined();
            expect(task.id).toBeDefined();
            expect(task.priority).toBe('URGENT');
            expect(task.due_date).toBe(dueDate);
            expect(task.assigned_to).toBe(user.id);

            const fetched = await repo.getTask(task.id);
            expect(fetched.priority).toBe('URGENT');
            expect(fetched.due_date).toBe(dueDate);
            expect(fetched.assigned_to).toBe(user.id);
        });

        test('updates task priority, due_date and assigned_to', async () => {
            const task = await repo.createTask({
                column_id: column.id,
                project_id: project.id,
                title: 'Initial',
            });

            expect(task.priority).toBe('MEDIUM');
            expect(task.due_date).toBeNull();
            expect(task.assigned_to).toBeNull();

            const updated = await repo.updateTask(task.id, {
                priority: 'HIGH',
                due_date: '2026-11-01T12:00:00.000Z',
                assigned_to: user.id,
            });

            expect(updated.priority).toBe('HIGH');
            expect(updated.due_date).toBe('2026-11-01T12:00:00.000Z');
            expect(updated.assigned_to).toBe(user.id);
        });

        test('filters tasks by priority and due_date in getTasksByProject', async () => {
            await repo.createTask({
                column_id: column.id,
                project_id: project.id,
                title: 'Task A',
                priority: 'LOW',
                due_date: '2026-10-15T10:00:00.000Z',
            });
            await repo.createTask({
                column_id: column.id,
                project_id: project.id,
                title: 'Task B',
                priority: 'HIGH',
                due_date: '2026-10-20T10:00:00.000Z',
            });

            const lowTasks = await repo.getTasksByProject(project.id, { priority: 'LOW' });
            expect(lowTasks).toHaveLength(1);
            expect(lowTasks[0].title).toBe('Task A');

            const dateTasks = await repo.getTasksByProject(project.id, { due_date: '2026-10-20' });
            expect(dateTasks).toHaveLength(1);
            expect(dateTasks[0].title).toBe('Task B');
        });

        test('throws foreign key error when assigned_to does not exist (error case)', async () => {
            await expect(
                repo.createTask({
                    column_id: column.id,
                    project_id: project.id,
                    title: 'Invalid Assignee Task',
                    assigned_to: '00000000-0000-0000-0000-000000000000',
                }),
            ).rejects.toThrow(/foreign key constraint fails/);
        });

        test('deletes a task successfully', async () => {
            const task = await repo.createTask({
                column_id: column.id,
                project_id: project.id,
                title: 'Delete me',
            });

            const deleted = await repo.deleteTask(task.id);
            expect(deleted).toBe(true);

            const fetched = await repo.getTask(task.id);
            expect(fetched).toBeNull();
        });

        test('returns false when deleting non-existent task (edge case)', async () => {
            const deleted = await repo.deleteTask('non-existent-task-id');
            expect(deleted).toBe(false);
        });
    });

    describe('Cascade deletion', () => {
        let user;
        let project;
        let column1;
        let column2;
        let task1;
        let task2;

        beforeEach(async () => {
            user = await repo.createUser({ email: 'cascade@example.com' });
            project = await repo.createProject({
                name: 'Cascade Project',
                owner_id: user.id,
                withDefaultColumns: false,
            });
            column1 = await repo.createColumn({
                project_id: project.id,
                name: 'Col 1',
                order_index: 0,
            });
            column2 = await repo.createColumn({
                project_id: project.id,
                name: 'Col 2',
                order_index: 1,
            });
            task1 = await repo.createTask({
                column_id: column1.id,
                project_id: project.id,
                title: 'Task 1 in Col 1',
            });
            task2 = await repo.createTask({
                column_id: column2.id,
                project_id: project.id,
                title: 'Task 2 in Col 2',
            });
        });

        test('deleting a column cascades and deletes only that column tasks', async () => {
            const deleted = await repo.deleteColumn(column1.id);
            expect(deleted).toBe(true);

            expect(await repo.getColumn(column1.id)).toBeNull();
            expect(await repo.getTask(task1.id)).toBeNull();

            expect(await repo.getColumn(column2.id)).not.toBeNull();
            expect(await repo.getTask(task2.id)).not.toBeNull();
        });

        test('deleting a project cascades and deletes all columns and tasks in that project', async () => {
            const deleted = await repo.deleteProject(project.id);
            expect(deleted).toBe(true);

            expect(await repo.getProject(project.id)).toBeNull();
            expect(await repo.getColumn(column1.id)).toBeNull();
            expect(await repo.getColumn(column2.id)).toBeNull();
            expect(await repo.getTask(task1.id)).toBeNull();
            expect(await repo.getTask(task2.id)).toBeNull();
            expect(await repo.getUser(user.id)).not.toBeNull();
        });

        test('deleting a user cascades and deletes projects, columns, and tasks', async () => {
            await db.execute('DELETE FROM users WHERE id = ?', [user.id]);

            expect(await repo.getUser(user.id)).toBeNull();
            expect(await repo.getProject(project.id)).toBeNull();
            expect(await repo.getColumn(column1.id)).toBeNull();
            expect(await repo.getColumn(column2.id)).toBeNull();
            expect(await repo.getTask(task1.id)).toBeNull();
            expect(await repo.getTask(task2.id)).toBeNull();
        });
    });
});
