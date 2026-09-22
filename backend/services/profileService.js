const db = require('../db');
const {
    hashPassword,
    verifyPassword,
} = require('../db/password');
const projectService = require('./projectService');

function createError(code, message) {
    const error = new Error(message);
    error.code = code;

    return error;
}

function normalizeEmail(email) {
    if (
        typeof email !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
            email.trim(),
        )
    ) {
        throw createError(
            'INVALID_EMAIL',
            'A valid email address is required',
        );
    }

    return email.trim().toLowerCase();
}

function normalizeDisplayName(displayName) {
    if (
        displayName === undefined ||
        displayName === null ||
        displayName.trim() === ''
    ) {
        return null;
    }

    const normalizedName = displayName.trim();

    if (normalizedName.length > 100) {
        throw createError(
            'INVALID_DISPLAY_NAME',
            'Display name must not exceed 100 characters',
        );
    }

    return normalizedName;
}

function formatUser(user) {
    return {
        id: user.id,
        displayName: user.displayName,
        email: user.email,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
    };
}

async function getProfile(userId) {
    const user = await db.getUserById(userId);

    if (!user) {
        throw createError(
            'USER_NOT_FOUND',
            'User not found',
        );
    }

    return formatUser(user);
}

async function updateProfile(
    userId,
    profileData,
) {
    const existingUser =
        await db.getUserById(userId);

    if (!existingUser) {
        throw createError(
            'USER_NOT_FOUND',
            'User not found',
        );
    }

    const email = normalizeEmail(
        profileData.email,
    );

    const displayName = normalizeDisplayName(
        profileData.displayName,
    );

    try {
        const updatedUser =
            await db.updateUserProfile(
                userId,
                displayName,
                email,
            );

        return formatUser(updatedUser);
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            throw createError(
                'EMAIL_ALREADY_EXISTS',
                'This email address is already used',
            );
        }

        throw error;
    }
}

async function changePassword(
    userId,
    currentPassword,
    newPassword,
) {
    if (
        typeof currentPassword !== 'string' ||
        currentPassword.length === 0
    ) {
        throw createError(
            'INVALID_CURRENT_PASSWORD',
            'Current password is required',
        );
    }

    if (
        typeof newPassword !== 'string' ||
        newPassword.length < 12
    ) {
        throw createError(
            'INVALID_NEW_PASSWORD',
            'New password must contain at least 12 characters',
        );
    }

    const user = await db.getUserById(userId);

    if (!user) {
        throw createError(
            'USER_NOT_FOUND',
            'User not found',
        );
    }

    const passwordIsValid =
        await verifyPassword(
            currentPassword,
            user.passwordHash,
        );

    if (!passwordIsValid) {
        throw createError(
            'INVALID_CURRENT_PASSWORD',
            'Current password is incorrect',
        );
    }

    const passwordHash =
        await hashPassword(newPassword);

    await db.updateUserPassword(
        userId,
        passwordHash,
    );
}

async function exportUserData(userId) {
    const profile = await getProfile(userId);
    const projects =
        await projectService.getProjects(userId);

    const projectDetails = await Promise.all(
        projects.map(project =>
            projectService.getProjectById(
                userId,
                project.id,
            ),
        ),
    );

    return {
        profile,
        projects: projectDetails,
    };
}

async function deleteUserAccount(
    userId,
    password,
) {
    const user = await db.getUserById(userId);

    if (!user) {
        throw createError(
            'USER_NOT_FOUND',
            'User not found',
        );
    }

    const passwordIsValid =
        await verifyPassword(
            password,
            user.passwordHash,
        );

    if (!passwordIsValid) {
        throw createError(
            'INVALID_CURRENT_PASSWORD',
            'Password is incorrect',
        );
    }

    const deleted = await db.deleteUser(userId);

    if (!deleted) {
        throw createError(
            'USER_NOT_FOUND',
            'User not found',
        );
    }
}

module.exports = {
    getProfile,
    updateProfile,
    changePassword,
    exportUserData,
    deleteUserAccount,
};