const invitationService = require('../../services/invitationService');

describe('invitationService', () => {
    const ownerId = 'owner-id';
    const projectId = 'project-id';
    const editorId = 'editor-id';
    const email = 'editor@example.com';
    let repo;

    beforeEach(() => {
        repo = {
            getProject: jest.fn(),
            isProjectOwner: jest.fn(),
            getUser: jest.fn(),
            getUserByEmail: jest.fn(),
            isProjectMember: jest.fn(),
            revokePendingProjectInvitations: jest.fn(),
            createProjectInvitation: jest.fn(),
            getProjectInvitationByTokenHash: jest.fn(),
            addProjectMember: jest.fn(),
            markProjectInvitationAccepted: jest.fn(),
            getProjectForUser: jest.fn(),
            getProjectMembers: jest.fn(),
            getProjectMember: jest.fn(),
            unassignProjectMemberTasks: jest.fn(),
            removeProjectMember: jest.fn(),
        };
    });

    describe('token helpers', () => {
        test('creates a random hexadecimal token', () => {
            const token = invitationService.createInvitationToken();
            expect(token).toMatch(/^[a-f0-9]{64}$/);
        });

        test('hashes tokens deterministically', () => {
            const first = invitationService.hashInvitationToken('token');
            const second = invitationService.hashInvitationToken('token');
            expect(first).toBe(second);
            expect(first).toMatch(/^[a-f0-9]{64}$/);
        });
    });

    describe('createInvitation', () => {
        beforeEach(() => {
            repo.getProject.mockResolvedValue({ id: projectId, name: 'Board' });
            repo.isProjectOwner.mockResolvedValue(true);
            repo.getUser.mockResolvedValue({ id: ownerId, email: 'owner@example.com' });
            repo.getUserByEmail.mockResolvedValue(null);
            repo.revokePendingProjectInvitations.mockResolvedValue(1);
            repo.createProjectInvitation.mockImplementation(async payload => ({
                id: 'invitation-id',
                project_id: payload.projectId,
                email: payload.email,
                role: payload.role,
                expires_at: payload.expiresAt,
                accepted_at: null,
                created_at: new Date(),
            }));
        });

        test('creates an editor invitation with normalized email and hashed token', async () => {
            const result = await invitationService.createInvitation(
                ownerId,
                projectId,
                '  EDITOR@EXAMPLE.COM  ',
                repo,
            );

            expect(repo.revokePendingProjectInvitations).toHaveBeenCalledWith(projectId, email);
            expect(repo.createProjectInvitation).toHaveBeenCalledWith(expect.objectContaining({
                projectId,
                email,
                role: 'EDITOR',
                invitedBy: ownerId,
                tokenHash: invitationService.hashInvitationToken(result.token),
                expiresAt: expect.any(Date),
            }));
            expect(result.invitation.email).toBe(email);
            expect(result.inviter).toEqual({ id: ownerId, email: 'owner@example.com' });
        });

        test.each([null, '', 42])('rejects invalid project id %p', async value => {
            await expect(
                invitationService.createInvitation(ownerId, value, email, repo),
            ).rejects.toMatchObject({ code: 'INVALID_PROJECT_ID' });
        });

        test.each([null, '', 'invalid', '@example.com'])('rejects invalid email %p', async value => {
            await expect(
                invitationService.createInvitation(ownerId, projectId, value, repo),
            ).rejects.toMatchObject({ code: 'INVALID_EMAIL' });
        });

        test('rejects a missing project', async () => {
            repo.getProject.mockResolvedValue(null);
            await expect(
                invitationService.createInvitation(ownerId, projectId, email, repo),
            ).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
        });

        test('rejects an invitation created by a non-owner', async () => {
            repo.isProjectOwner.mockResolvedValue(false);
            await expect(
                invitationService.createInvitation(editorId, projectId, email, repo),
            ).rejects.toMatchObject({ code: 'PROJECT_OWNER_REQUIRED' });
        });

        test('rejects inviting the owner', async () => {
            repo.getUser.mockResolvedValue({ id: ownerId, email });
            await expect(
                invitationService.createInvitation(ownerId, projectId, email, repo),
            ).rejects.toMatchObject({ code: 'OWNER_CANNOT_BE_INVITED' });
        });

        test('rejects inviting an existing member', async () => {
            repo.getUserByEmail.mockResolvedValue({ id: editorId, email });
            repo.isProjectMember.mockResolvedValue(true);
            await expect(
                invitationService.createInvitation(ownerId, projectId, email, repo),
            ).rejects.toMatchObject({ code: 'USER_ALREADY_MEMBER' });
        });
    });

    describe('getInvitationPreview', () => {
        const validInvitation = {
            project_name: 'Board',
            email,
            role: 'EDITOR',
            expires_at: new Date(Date.now() + 3600000).toISOString(),
            accepted_at: null,
            revoked_at: null,
        };

        test('returns a safe invitation preview', async () => {
            repo.getProjectInvitationByTokenHash.mockResolvedValue(validInvitation);
            await expect(
                invitationService.getInvitationPreview('token', repo),
            ).resolves.toEqual({
                projectName: 'Board',
                email,
                role: 'EDITOR',
                expiresAt: validInvitation.expires_at,
            });
        });

        test.each([
            [null, 'INVALID_INVITATION_TOKEN'],
            ['', 'INVALID_INVITATION_TOKEN'],
        ])('rejects invalid token %p', async (token, code) => {
            await expect(
                invitationService.getInvitationPreview(token, repo),
            ).rejects.toMatchObject({ code });
        });

        test.each([
            [null, 'INVITATION_NOT_FOUND'],
            [{ ...validInvitation, revoked_at: new Date() }, 'INVITATION_REVOKED'],
            [{ ...validInvitation, accepted_at: new Date() }, 'INVITATION_ALREADY_ACCEPTED'],
            [{ ...validInvitation, expires_at: new Date(Date.now() - 1000) }, 'INVITATION_EXPIRED'],
            [{ ...validInvitation, expires_at: 'invalid' }, 'INVITATION_EXPIRED'],
        ])('rejects unavailable invitation %#', async (invitation, code) => {
            repo.getProjectInvitationByTokenHash.mockResolvedValue(invitation);
            await expect(
                invitationService.getInvitationPreview('token', repo),
            ).rejects.toMatchObject({ code });
        });
    });

    describe('acceptInvitation', () => {
        let invitation;

        beforeEach(() => {
            invitation = {
                id: 'invitation-id',
                project_id: projectId,
                email,
                role: 'EDITOR',
                expires_at: new Date(Date.now() + 3600000).toISOString(),
                accepted_at: null,
                revoked_at: null,
            };
            repo.getUser.mockResolvedValue({ id: editorId, email });
            repo.getProjectInvitationByTokenHash.mockResolvedValue(invitation);
            repo.getProject.mockResolvedValue({ id: projectId, name: 'Board' });
            repo.addProjectMember.mockResolvedValue({
                project_id: projectId,
                user_id: editorId,
                role: 'EDITOR',
            });
            repo.markProjectInvitationAccepted.mockResolvedValue(true);
        });

        test('accepts an invitation and adds the editor', async () => {
            const result = await invitationService.acceptInvitation(editorId, 'token', repo);
            expect(repo.addProjectMember).toHaveBeenCalledWith({
                projectId,
                userId: editorId,
                role: 'EDITOR',
            });
            expect(repo.markProjectInvitationAccepted).toHaveBeenCalledWith('invitation-id');
            expect(result.member.role).toBe('EDITOR');
        });

        test('rejects a missing user', async () => {
            repo.getUser.mockResolvedValue(null);
            await expect(
                invitationService.acceptInvitation(editorId, 'token', repo),
            ).rejects.toMatchObject({ code: 'USER_NOT_FOUND' });
        });

        test('rejects another email address', async () => {
            repo.getUser.mockResolvedValue({ id: editorId, email: 'other@example.com' });
            await expect(
                invitationService.acceptInvitation(editorId, 'token', repo),
            ).rejects.toMatchObject({ code: 'INVITATION_EMAIL_MISMATCH' });
        });

        test('rejects when project disappeared', async () => {
            repo.getProject.mockResolvedValue(null);
            await expect(
                invitationService.acceptInvitation(editorId, 'token', repo),
            ).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
        });

        test('rejects when acceptance update fails', async () => {
            repo.markProjectInvitationAccepted.mockResolvedValue(false);
            await expect(
                invitationService.acceptInvitation(editorId, 'token', repo),
            ).rejects.toMatchObject({ code: 'INVITATION_ACCEPTANCE_FAILED' });
        });
    });

    test('getProjectMembers returns members to an authorized user', async () => {
        const members = [{ id: ownerId, role: 'OWNER' }];
        repo.getProjectForUser.mockResolvedValue({ id: projectId });
        repo.getProjectMembers.mockResolvedValue(members);
        await expect(
            invitationService.getProjectMembers(ownerId, projectId, repo),
        ).resolves.toEqual(members);
    });

    test('getProjectMembers rejects an unauthorized user', async () => {
        repo.getProjectForUser.mockResolvedValue(null);
        await expect(
            invitationService.getProjectMembers('outsider', projectId, repo),
        ).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
    });

    describe('removeProjectMember', () => {
        test('unassigns tasks and removes the member', async () => {
            repo.isProjectOwner.mockResolvedValue(true);
            repo.getProjectMember.mockResolvedValue({ user_id: editorId });
            repo.removeProjectMember.mockResolvedValue(true);

            await expect(
                invitationService.removeProjectMember(ownerId, projectId, editorId, repo),
            ).resolves.toBe(true);
            expect(repo.unassignProjectMemberTasks).toHaveBeenCalledWith(projectId, editorId);
            expect(repo.removeProjectMember).toHaveBeenCalledWith(projectId, editorId);
        });

        test('rejects a non-owner', async () => {
            repo.isProjectOwner.mockResolvedValue(false);
            await expect(
                invitationService.removeProjectMember(editorId, projectId, ownerId, repo),
            ).rejects.toMatchObject({ code: 'PROJECT_OWNER_REQUIRED' });
        });

        test('rejects a missing member', async () => {
            repo.isProjectOwner.mockResolvedValue(true);
            repo.getProjectMember.mockResolvedValue(null);
            await expect(
                invitationService.removeProjectMember(ownerId, projectId, editorId, repo),
            ).rejects.toMatchObject({ code: 'PROJECT_MEMBER_NOT_FOUND' });
        });
    });
});
