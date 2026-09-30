const projectService = require(
    '../../services/projectService',
);

describe('projectService unit tests', () => {
    let repo;
    let userId;

    beforeEach(() => {
        userId = 'user-id';

        repo = {
            createProject: jest.fn(),
            getProjectsForUser: jest.fn(),
            getProjectForUser: jest.fn(),
            getColumnsByProject: jest.fn(),
            getTasksByProject: jest.fn(),
            getProjectMembers: jest.fn(),
        };
    });

    describe('createProject', () => {
        test('creates a project with trimmed values', async () => {
            repo.createProject.mockImplementation(
                async payload => ({
                    id: 'project-id',
                    ...payload,
                }),
            );

            const project =
                await projectService.createProject(
                    userId,
                    {
                        name:
                            '  My New Board  ',
                        description:
                            '  Board description  ',
                    },
                    repo,
                );

            expect(
                repo.createProject,
            ).toHaveBeenCalledWith({
                name: 'My New Board',
                description:
                    'Board description',
                owner_id: userId,
                withDefaultColumns: true,
            });

            expect(project).toEqual(
                expect.objectContaining({
                    id: 'project-id',
                    name: 'My New Board',
                    description:
                        'Board description',
                    owner_id: userId,
                }),
            );
        });

        test('allows null or omitted description', async () => {
            repo.createProject.mockImplementation(
                async payload => ({
                    id: 'project-id',
                    ...payload,
                }),
            );

            const project =
                await projectService.createProject(
                    userId,
                    {
                        name: 'No Desc',
                    },
                    repo,
                );

            expect(project.name).toBe(
                'No Desc',
            );

            expect(
                project.description,
            ).toBeNull();

            expect(
                repo.createProject,
            ).toHaveBeenCalledWith({
                name: 'No Desc',
                description: null,
                owner_id: userId,
                withDefaultColumns: true,
            });
        });

        test.each([
            undefined,
            null,
            '',
            '   ',
            123,
        ])(
            'throws INVALID_NAME for invalid name %p',
            async invalidName => {
                await expect(
                    projectService.createProject(
                        userId,
                        {
                            name: invalidName,
                        },
                        repo,
                    ),
                ).rejects.toMatchObject({
                    code: 'INVALID_NAME',
                    message:
                        'Project name is required and must be non-empty',
                });

                expect(
                    repo.createProject,
                ).not.toHaveBeenCalled();
            },
        );

        test('throws INVALID_DESCRIPTION when description is not a string', async () => {
            await expect(
                projectService.createProject(
                    userId,
                    {
                        name: 'Test',
                        description: 1234,
                    },
                    repo,
                ),
            ).rejects.toMatchObject({
                code: 'INVALID_DESCRIPTION',
                message:
                    'Project description must be a string if provided',
            });

            expect(
                repo.createProject,
            ).not.toHaveBeenCalled();
        });
    });

    describe('getProjects', () => {
        test('returns owned and shared projects', async () => {
            repo.getProjectsForUser
                .mockResolvedValue([
                    {
                        id: 'owned-project',
                        name: 'Owned project',
                        owner_id: userId,
                        current_user_role:
                            'OWNER',
                    },
                    {
                        id: 'shared-project',
                        name: 'Shared project',
                        owner_id:
                            'another-user-id',
                        current_user_role:
                            'EDITOR',
                    },
                ]);

            const projects =
                await projectService.getProjects(
                    userId,
                    repo,
                );

            expect(
                repo.getProjectsForUser,
            ).toHaveBeenCalledWith(userId);

            expect(projects).toHaveLength(2);

            expect(projects).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        id: 'owned-project',
                        current_user_role:
                            'OWNER',
                    }),
                    expect.objectContaining({
                        id: 'shared-project',
                        current_user_role:
                            'EDITOR',
                    }),
                ]),
            );
        });

        test('returns an empty array when user has no accessible project', async () => {
            repo.getProjectsForUser
                .mockResolvedValue([]);

            const projects =
                await projectService.getProjects(
                    userId,
                    repo,
                );

            expect(projects).toEqual([]);
        });
    });

    describe('getProjectById', () => {
        test('returns project with columns, tasks and members', async () => {
            const projectId = 'project-id';

            const project = {
                id: projectId,
                name: 'Full Board',
                owner_id: userId,
                current_user_role: 'OWNER',
            };

            const columns = [
                {
                    id: 'todo-column',
                    project_id: projectId,
                    name: 'To Do',
                    order_index: 0,
                },
                {
                    id: 'doing-column',
                    project_id: projectId,
                    name: 'In Progress',
                    order_index: 1,
                },
                {
                    id: 'done-column',
                    project_id: projectId,
                    name: 'Done',
                    order_index: 2,
                },
            ];

            const tasks = [
                {
                    id: 'task-id',
                    project_id: projectId,
                    column_id: 'todo-column',
                    title: 'First Task',
                    description:
                        'First task details',
                },
            ];

            const members = [
                {
                    id: userId,
                    email:
                        'owner@example.com',
                    role: 'OWNER',
                },
                {
                    id: 'editor-id',
                    email:
                        'editor@example.com',
                    role: 'EDITOR',
                },
            ];

            repo.getProjectForUser
                .mockResolvedValue(project);

            repo.getColumnsByProject
                .mockResolvedValue(columns);

            repo.getTasksByProject
                .mockResolvedValue(tasks);

            repo.getProjectMembers
                .mockResolvedValue(members);

            const result =
                await projectService
                    .getProjectById(
                        userId,
                        projectId,
                        {},
                        repo,
                    );

            expect(
                repo.getProjectForUser,
            ).toHaveBeenCalledWith(
                projectId,
                userId,
            );

            expect(
                repo.getColumnsByProject,
            ).toHaveBeenCalledWith(
                projectId,
            );

            expect(
                repo.getTasksByProject,
            ).toHaveBeenCalledWith(
                projectId,
                {},
            );

            expect(
                repo.getProjectMembers,
            ).toHaveBeenCalledWith(
                projectId,
            );

            expect(result.id).toBe(
                projectId,
            );

            expect(result.columns).toHaveLength(
                3,
            );

            expect(result.tasks).toEqual(
                tasks,
            );

            expect(result.members).toEqual(
                members,
            );

            const todoColumn =
                result.columns.find(
                    column =>
                        column.id ===
                        'todo-column',
                );

            expect(
                todoColumn.tasks,
            ).toEqual(tasks);

            const doingColumn =
                result.columns.find(
                    column =>
                        column.id ===
                        'doing-column',
                );

            expect(
                doingColumn.tasks,
            ).toEqual([]);
        });

        test('allows an editor to retrieve a shared project', async () => {
            const editorId = 'editor-id';
            const projectId =
                'shared-project-id';

            repo.getProjectForUser
                .mockResolvedValue({
                    id: projectId,
                    name:
                        'Collaborative project',
                    owner_id: userId,
                    current_user_role:
                        'EDITOR',
                });

            repo.getColumnsByProject
                .mockResolvedValue([]);

            repo.getTasksByProject
                .mockResolvedValue([]);

            repo.getProjectMembers
                .mockResolvedValue([
                    {
                        id: userId,
                        email:
                            'owner@example.com',
                        role: 'OWNER',
                    },
                    {
                        id: editorId,
                        email:
                            'editor@example.com',
                        role: 'EDITOR',
                    },
                ]);

            const result =
                await projectService
                    .getProjectById(
                        editorId,
                        projectId,
                        {},
                        repo,
                    );

            expect(
                repo.getProjectForUser,
            ).toHaveBeenCalledWith(
                projectId,
                editorId,
            );

            expect(
                result.current_user_role,
            ).toBe('EDITOR');

            expect(result.members).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        id: userId,
                        role: 'OWNER',
                    }),
                    expect.objectContaining({
                        id: editorId,
                        role: 'EDITOR',
                    }),
                ]),
            );
        });

        test('filters tasks by priority', async () => {
            const projectId = 'project-id';

            repo.getProjectForUser
                .mockResolvedValue({
                    id: projectId,
                    owner_id: userId,
                    current_user_role:
                        'OWNER',
                });

            repo.getColumnsByProject
                .mockResolvedValue([]);

            repo.getTasksByProject
                .mockResolvedValue([
                    {
                        id: 'high-task',
                        priority: 'HIGH',
                    },
                ]);

            repo.getProjectMembers
                .mockResolvedValue([]);

            const result =
                await projectService
                    .getProjectById(
                        userId,
                        projectId,
                        {
                            priority: 'high',
                        },
                        repo,
                    );

            expect(
                repo.getTasksByProject,
            ).toHaveBeenCalledWith(
                projectId,
                {
                    priority: 'HIGH',
                },
            );

            expect(result.tasks).toHaveLength(
                1,
            );
        });

        test('filters tasks by due date', async () => {
            const projectId = 'project-id';

            repo.getProjectForUser
                .mockResolvedValue({
                    id: projectId,
                    owner_id: userId,
                    current_user_role:
                        'OWNER',
                });

            repo.getColumnsByProject
                .mockResolvedValue([]);

            repo.getTasksByProject
                .mockResolvedValue([
                    {
                        id: 'dated-task',
                        due_date: '2026-10-10',
                    },
                ]);

            repo.getProjectMembers
                .mockResolvedValue([]);

            const result =
                await projectService
                    .getProjectById(
                        userId,
                        projectId,
                        {
                            due_date:
                                '2026-10-10',
                        },
                        repo,
                    );

            expect(
                repo.getTasksByProject,
            ).toHaveBeenCalledWith(
                projectId,
                {
                    due_date:
                        '2026-10-10',
                },
            );

            expect(result.tasks).toHaveLength(
                1,
            );
        });

        test('throws INVALID_PRIORITY_FILTER when priority is invalid', async () => {
            await expect(
                projectService.getProjectById(
                    userId,
                    'project-id',
                    {
                        priority: 'UNKNOWN',
                    },
                    repo,
                ),
            ).rejects.toMatchObject({
                code:
                    'INVALID_PRIORITY_FILTER',
                message:
                    'Priority filter must be one of: LOW, MEDIUM, HIGH, URGENT',
            });
        });

        test('throws INVALID_DUE_DATE_FILTER when due date is invalid', async () => {
            await expect(
                projectService.getProjectById(
                    userId,
                    'project-id',
                    {
                        due_date:
                            'invalid-date',
                    },
                    repo,
                ),
            ).rejects.toMatchObject({
                code:
                    'INVALID_DUE_DATE_FILTER',
                message:
                    'Due date filter must be a valid date string',
            });
        });

        test('throws PROJECT_NOT_FOUND when project does not exist', async () => {
            repo.getProjectForUser
                .mockResolvedValue(undefined);

            await expect(
                projectService.getProjectById(
                    userId,
                    'missing-project',
                    {},
                    repo,
                ),
            ).rejects.toMatchObject({
                code: 'PROJECT_NOT_FOUND',
                message:
                    'Project not found',
            });
        });

        test('throws PROJECT_NOT_FOUND when user has no project access', async () => {
            repo.getProjectForUser
                .mockResolvedValue(undefined);

            await expect(
                projectService.getProjectById(
                    'outsider-id',
                    'private-project',
                    {},
                    repo,
                ),
            ).rejects.toMatchObject({
                code: 'PROJECT_NOT_FOUND',
                message:
                    'Project not found',
            });
        });

        test.each([
            undefined,
            null,
            '',
            123,
        ])(
            'throws INVALID_PROJECT_ID for invalid id %p',
            async invalidProjectId => {
                await expect(
                    projectService
                        .getProjectById(
                            userId,
                            invalidProjectId,
                            {},
                            repo,
                        ),
                ).rejects.toMatchObject({
                    code:
                        'INVALID_PROJECT_ID',
                    message:
                        'Project ID is required',
                });

                expect(
                    repo.getProjectForUser,
                ).not.toHaveBeenCalled();
            },
        );
    });
});