const db = require('../../db');
const password = require('../../db/password');
const projectService = require('../../services/projectService');
const profileService = require('../../services/profileService');

jest.mock('../../db');
jest.mock('../../db/password');
jest.mock('../../services/projectService');

describe('profileService', () => {
    const userId = 'user-id';
    const storedUser = {
        id: userId,
        displayName: 'John',
        email: 'john@example.com',
        passwordHash: 'stored-hash',
        createdAt: '2026-01-01',
        updatedAt: '2026-01-02',
    };

    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('getProfile returns a formatted user', async () => {
        db.getUserById.mockResolvedValue(storedUser);
        await expect(profileService.getProfile(userId)).resolves.toEqual({
            id: userId,
            displayName: 'John',
            email: 'john@example.com',
            createdAt: '2026-01-01',
            updatedAt: '2026-01-02',
        });
    });

    test('getProfile rejects a missing user', async () => {
        db.getUserById.mockResolvedValue(null);
        await expect(profileService.getProfile(userId)).rejects.toMatchObject({
            code: 'USER_NOT_FOUND',
        });
    });

    describe('updateProfile', () => {
        beforeEach(() => {
            db.getUserById.mockResolvedValue(storedUser);
            db.updateUserProfile.mockImplementation(async (id, displayName, email) => ({
                ...storedUser,
                id,
                displayName,
                email,
            }));
        });

        test('normalizes and updates profile fields', async () => {
            const result = await profileService.updateProfile(userId, {
                displayName: '  Jane Doe  ',
                email: '  JANE@EXAMPLE.COM  ',
            });
            expect(db.updateUserProfile).toHaveBeenCalledWith(
                userId,
                'Jane Doe',
                'jane@example.com',
            );
            expect(result.displayName).toBe('Jane Doe');
        });

        test.each([undefined, null, ''])('accepts empty display name %p', async displayName => {
            await profileService.updateProfile(userId, {
                displayName,
                email: 'john@example.com',
            });
            expect(db.updateUserProfile).toHaveBeenCalledWith(
                userId,
                null,
                'john@example.com',
            );
        });

        test.each([null, '', 'invalid'])('rejects invalid email %p', async email => {
            await expect(
                profileService.updateProfile(userId, { displayName: 'John', email }),
            ).rejects.toMatchObject({ code: 'INVALID_EMAIL' });
        });

        test('rejects a display name longer than 100 characters', async () => {
            await expect(
                profileService.updateProfile(userId, {
                    displayName: 'a'.repeat(101),
                    email: 'john@example.com',
                }),
            ).rejects.toMatchObject({ code: 'INVALID_DISPLAY_NAME' });
        });

        test('maps duplicate email errors', async () => {
            db.updateUserProfile.mockRejectedValue({ code: 'ER_DUP_ENTRY' });
            await expect(
                profileService.updateProfile(userId, {
                    displayName: 'John',
                    email: 'used@example.com',
                }),
            ).rejects.toMatchObject({ code: 'EMAIL_ALREADY_EXISTS' });
        });

        test('rethrows unexpected database errors', async () => {
            const error = new Error('Database failure');
            db.updateUserProfile.mockRejectedValue(error);
            await expect(
                profileService.updateProfile(userId, {
                    displayName: 'John',
                    email: 'john@example.com',
                }),
            ).rejects.toBe(error);
        });
    });

    describe('changePassword', () => {
        test.each([
            [undefined, 'valid-password-123', 'INVALID_CURRENT_PASSWORD'],
            ['', 'valid-password-123', 'INVALID_CURRENT_PASSWORD'],
            ['current-password', 'short', 'INVALID_NEW_PASSWORD'],
        ])('validates passwords', async (currentPassword, newPassword, code) => {
            await expect(
                profileService.changePassword(userId, currentPassword, newPassword),
            ).rejects.toMatchObject({ code });
        });

        test('changes password after verifying the current password', async () => {
            db.getUserById.mockResolvedValue(storedUser);
            password.verifyPassword.mockResolvedValue(true);
            password.hashPassword.mockResolvedValue('new-hash');

            await profileService.changePassword(
                userId,
                'current-password',
                'new-password-123',
            );

            expect(password.verifyPassword).toHaveBeenCalledWith(
                'current-password',
                'stored-hash',
            );
            expect(password.hashPassword).toHaveBeenCalledWith('new-password-123');
            expect(db.updateUserPassword).toHaveBeenCalledWith(userId, 'new-hash');
        });

        test('rejects an incorrect current password', async () => {
            db.getUserById.mockResolvedValue(storedUser);
            password.verifyPassword.mockResolvedValue(false);
            await expect(
                profileService.changePassword(
                    userId,
                    'wrong-password',
                    'new-password-123',
                ),
            ).rejects.toMatchObject({ code: 'INVALID_CURRENT_PASSWORD' });
        });
    });

    test('exportUserData returns profile and complete projects', async () => {
        db.getUserById.mockResolvedValue(storedUser);
        projectService.getProjects.mockResolvedValue([
            { id: 'p1' },
            { id: 'p2' },
        ]);
        projectService.getProjectById
            .mockResolvedValueOnce({ id: 'p1', columns: [] })
            .mockResolvedValueOnce({ id: 'p2', columns: [] });

        const result = await profileService.exportUserData(userId);
        expect(result.projects).toHaveLength(2);
        expect(projectService.getProjectById).toHaveBeenNthCalledWith(1, userId, 'p1');
        expect(projectService.getProjectById).toHaveBeenNthCalledWith(2, userId, 'p2');
    });

    describe('deleteUserAccount', () => {
        test('verifies password and deletes account', async () => {
            db.getUserById.mockResolvedValue(storedUser);
            password.verifyPassword.mockResolvedValue(true);
            db.deleteUser.mockResolvedValue(true);

            await profileService.deleteUserAccount(userId, 'current-password');

            expect(db.deleteUser).toHaveBeenCalledWith(userId);
        });

        test('rejects an incorrect password', async () => {
            db.getUserById.mockResolvedValue(storedUser);
            password.verifyPassword.mockResolvedValue(false);
            await expect(
                profileService.deleteUserAccount(userId, 'wrong-password'),
            ).rejects.toMatchObject({ code: 'INVALID_CURRENT_PASSWORD' });
        });

        test('rejects when deletion affects no user', async () => {
            db.getUserById.mockResolvedValue(storedUser);
            password.verifyPassword.mockResolvedValue(true);
            db.deleteUser.mockResolvedValue(false);
            await expect(
                profileService.deleteUserAccount(userId, 'current-password'),
            ).rejects.toMatchObject({ code: 'USER_NOT_FOUND' });
        });
    });
});
