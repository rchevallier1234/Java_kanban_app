const profileService = require('../../services/profileService');
const profileController = require('../../controllers/profileController');

jest.mock('../../services/profileService');

describe('profileController', () => {
    let req;
    let res;
    let consoleError;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            user: { id: 'user-id' },
            body: {},
        };
        res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn().mockReturnThis(),
            send: jest.fn().mockReturnThis(),
            setHeader: jest.fn(),
            clearCookie: jest.fn(),
        };
        consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    test('getProfile returns user', async () => {
        const user = { id: 'user-id', email: 'user@example.com' };
        profileService.getProfile.mockResolvedValue(user);
        await profileController.getProfile(req, res);
        expect(profileService.getProfile).toHaveBeenCalledWith('user-id');
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith({ user });
    });

    test('updateProfile returns updated user', async () => {
        req.body = { email: 'new@example.com', displayName: 'New' };
        const user = { id: 'user-id', ...req.body };
        profileService.updateProfile.mockResolvedValue(user);
        await profileController.updateProfile(req, res);
        expect(profileService.updateProfile).toHaveBeenCalledWith('user-id', req.body);
        expect(res.json).toHaveBeenCalledWith({ user });
    });

    test('changePassword returns 204', async () => {
        req.body = { currentPassword: 'old-password', newPassword: 'new-password-123' };
        profileService.changePassword.mockResolvedValue(undefined);
        await profileController.changePassword(req, res);
        expect(profileService.changePassword).toHaveBeenCalledWith(
            'user-id',
            'old-password',
            'new-password-123',
        );
        expect(res.status).toHaveBeenCalledWith(204);
        expect(res.send).toHaveBeenCalled();
    });

    test('exportData sets download headers and returns data', async () => {
        const data = { profile: { id: 'user-id' }, projects: [] };
        profileService.exportUserData.mockResolvedValue(data);
        await profileController.exportData(req, res);
        expect(res.setHeader).toHaveBeenCalledWith(
            'Content-Type',
            'application/json; charset=utf-8',
        );
        expect(res.setHeader).toHaveBeenCalledWith(
            'Content-Disposition',
            'attachment; filename="personal-data.json"',
        );
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining(data));
        expect(res.json.mock.calls[0][0].exportedAt).toEqual(expect.any(String));
    });

    test('deleteAccount validates password', async () => {
        await profileController.deleteAccount(req, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({ error: 'Password is required' });
        expect(profileService.deleteUserAccount).not.toHaveBeenCalled();
    });

    test('deleteAccount clears authentication cookies', async () => {
        req.body.password = 'password';
        profileService.deleteUserAccount.mockResolvedValue(undefined);
        await profileController.deleteAccount(req, res);
        expect(profileService.deleteUserAccount).toHaveBeenCalledWith('user-id', 'password');
        expect(res.clearCookie).toHaveBeenCalledTimes(2);
        expect(res.clearCookie).toHaveBeenCalledWith(
            'access_token',
            expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/' }),
        );
        expect(res.clearCookie).toHaveBeenCalledWith(
            'refresh_token',
            expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/' }),
        );
        expect(res.status).toHaveBeenCalledWith(204);
    });

    test.each([
        ['INVALID_EMAIL', 400],
        ['INVALID_DISPLAY_NAME', 400],
        ['INVALID_CURRENT_PASSWORD', 400],
        ['INVALID_NEW_PASSWORD', 400],
        ['EMAIL_ALREADY_EXISTS', 409],
        ['USER_NOT_FOUND', 404],
    ])('maps %s to status %s', async (code, status) => {
        const error = new Error('Profile error');
        error.code = code;
        profileService.getProfile.mockRejectedValue(error);
        await profileController.getProfile(req, res);
        expect(res.status).toHaveBeenCalledWith(status);
        expect(res.json).toHaveBeenCalledWith({ error: 'Profile error' });
    });

    test('maps unexpected errors to 500', async () => {
        profileService.getProfile.mockRejectedValue(new Error('Crash'));
        await profileController.getProfile(req, res);
        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({
            error: 'Unable to complete profile operation',
        });
    });
});
