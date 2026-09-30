const invitationService = require('../../services/invitationService');
const emailService = require('../../services/emailService');
const invitationController = require('../../controllers/invitationController');

jest.mock('../../services/invitationService');
jest.mock('../../services/emailService');
jest.mock('../../logger', () => ({
    info: jest.fn(),
    error: jest.fn(),
}));

describe('invitationController', () => {
    let req;
    let res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            user: { id: 'owner-id' },
            params: {},
            query: {},
            body: {},
        };
        res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn().mockReturnThis(),
            send: jest.fn().mockReturnThis(),
        };
    });

    test('create sends invitation email and returns 201', async () => {
        req.params.projectId = 'project-id';
        req.body.email = 'editor@example.com';
        const result = {
            invitation: {
                id: 'invitation-id',
                email: 'editor@example.com',
                expiresAt: '2026-10-02T12:00:00.000Z',
            },
            project: { id: 'project-id', name: 'Board' },
            inviter: { id: 'owner-id', email: 'owner@example.com' },
            token: 'token',
        };
        invitationService.createInvitation.mockResolvedValue(result);
        emailService.sendProjectInvitation.mockResolvedValue({ messageId: 'message-id' });

        await invitationController.create(req, res);

        expect(emailService.sendProjectInvitation).toHaveBeenCalledWith({
            recipientEmail: 'editor@example.com',
            projectName: 'Board',
            inviterEmail: 'owner@example.com',
            token: 'token',
            expiresAt: '2026-10-02T12:00:00.000Z',
        });
        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json).toHaveBeenCalledWith({ invitation: result.invitation });
    });

    test('create returns 502 when email delivery fails', async () => {
        req.params.projectId = 'project-id';
        req.body.email = 'editor@example.com';
        invitationService.createInvitation.mockResolvedValue({
            invitation: { id: 'invitation-id', email: 'editor@example.com' },
            project: { name: 'Board' },
            inviter: { email: 'owner@example.com' },
            token: 'token',
        });
        emailService.sendProjectInvitation.mockRejectedValue(new Error('SMTP error'));

        await invitationController.create(req, res);

        expect(res.status).toHaveBeenCalledWith(502);
    });

    test('preview returns invitation', async () => {
        req.query.token = 'token';
        const invitation = { projectName: 'Board' };
        invitationService.getInvitationPreview.mockResolvedValue(invitation);
        await invitationController.preview(req, res);
        expect(invitationService.getInvitationPreview).toHaveBeenCalledWith('token');
        expect(res.json).toHaveBeenCalledWith({ invitation });
    });

    test('accept returns project and member', async () => {
        req.body.token = 'token';
        const result = { project: { id: 'project-id' }, member: { role: 'EDITOR' } };
        invitationService.acceptInvitation.mockResolvedValue(result);
        await invitationController.accept(req, res);
        expect(invitationService.acceptInvitation).toHaveBeenCalledWith('owner-id', 'token');
        expect(res.json).toHaveBeenCalledWith(result);
    });

    test('getMembers returns members', async () => {
        req.params.projectId = 'project-id';
        const members = [{ id: 'owner-id' }];
        invitationService.getProjectMembers.mockResolvedValue(members);
        await invitationController.getMembers(req, res);
        expect(res.json).toHaveBeenCalledWith({ members });
    });

    test('removeMember returns 204', async () => {
        req.params = { projectId: 'project-id', userId: 'editor-id' };
        invitationService.removeProjectMember.mockResolvedValue(true);
        await invitationController.removeMember(req, res);
        expect(invitationService.removeProjectMember).toHaveBeenCalledWith(
            'owner-id',
            'project-id',
            'editor-id',
        );
        expect(res.status).toHaveBeenCalledWith(204);
        expect(res.send).toHaveBeenCalled();
    });

    test.each([
        ['INVALID_EMAIL', 400],
        ['INVALID_PROJECT_ID', 400],
        ['INVALID_INVITATION_TOKEN', 400],
        ['PROJECT_OWNER_REQUIRED', 403],
        ['INVITATION_EMAIL_MISMATCH', 403],
        ['PROJECT_NOT_FOUND', 404],
        ['INVITATION_NOT_FOUND', 404],
        ['USER_NOT_FOUND', 404],
        ['PROJECT_MEMBER_NOT_FOUND', 404],
        ['OWNER_CANNOT_BE_INVITED', 409],
        ['USER_ALREADY_MEMBER', 409],
        ['INVITATION_ALREADY_ACCEPTED', 409],
        ['INVITATION_EXPIRED', 410],
        ['INVITATION_REVOKED', 410],
    ])('maps %s to HTTP %s', async (code, status) => {
        const error = new Error('Invitation error');
        error.code = code;
        invitationService.getInvitationPreview.mockRejectedValue(error);
        await invitationController.preview(req, res);
        expect(res.status).toHaveBeenCalledWith(status);
        expect(res.json).toHaveBeenCalledWith({ error: 'Invitation error' });
    });

    test('maps unexpected errors to 500', async () => {
        invitationService.getInvitationPreview.mockRejectedValue(new Error('Crash'));
        await invitationController.preview(req, res);
        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({
            error: 'Unable to complete invitation operation',
        });
    });
});
