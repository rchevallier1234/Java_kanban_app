const profileService = require(
    '../services/profileService',
);

function handleError(res, error) {
    if (
        error.code === 'INVALID_EMAIL' ||
        error.code === 'INVALID_DISPLAY_NAME' ||
        error.code === 'INVALID_CURRENT_PASSWORD' ||
        error.code === 'INVALID_NEW_PASSWORD'
    ) {
        return res.status(400).json({
            error: error.message,
        });
    }

    if (error.code === 'EMAIL_ALREADY_EXISTS') {
        return res.status(409).json({
            error: error.message,
        });
    }

    if (error.code === 'USER_NOT_FOUND') {
        return res.status(404).json({
            error: error.message,
        });
    }

    console.error('Profile operation failed:', error);

    return res.status(500).json({
        error: 'Unable to complete profile operation',
    });
}

async function getProfile(req, res) {
    try {
        const user =
            await profileService.getProfile(
                req.user.id,
            );

        return res.status(200).json({
            user,
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function updateProfile(req, res) {
    try {
        const user =
            await profileService.updateProfile(
                req.user.id,
                req.body || {},
            );

        return res.status(200).json({
            user,
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function changePassword(req, res) {
    try {
        const {
            currentPassword,
            newPassword,
        } = req.body || {};

        await profileService.changePassword(
            req.user.id,
            currentPassword,
            newPassword,
        );

        return res.status(204).send();
    } catch (error) {
        return handleError(res, error);
    }
}

async function exportData(req, res) {
    try {
        const data =
            await profileService.exportUserData(
                req.user.id,
            );

        const exportDocument = {
            exportedAt: new Date().toISOString(),
            ...data,
        };

        res.setHeader(
            'Content-Type',
            'application/json; charset=utf-8',
        );

        res.setHeader(
            'Content-Disposition',
            'attachment; filename="personal-data.json"',
        );

        return res.status(200).json(
            exportDocument,
        );
    } catch (error) {
        return handleError(res, error);
    }
}

async function deleteAccount(req, res) {
    try {
        const { password } = req.body || {};

        if (
            typeof password !== 'string' ||
            password.length === 0
        ) {
            return res.status(400).json({
                error: 'Password is required',
            });
        }

        await profileService.deleteUserAccount(
            req.user.id,
            password,
        );

        const cookieOptions = {
            httpOnly: true,
            secure:
                process.env.NODE_ENV ===
                'production',
            sameSite: 'lax',
            path: '/',
        };

        res.clearCookie(
            'access_token',
            cookieOptions,
        );

        res.clearCookie(
            'refresh_token',
            cookieOptions,
        );

        return res.status(204).send();
    } catch (error) {
        return handleError(res, error);
    }
}

module.exports = {
    getProfile,
    updateProfile,
    changePassword,
    exportData,
    deleteAccount,
};