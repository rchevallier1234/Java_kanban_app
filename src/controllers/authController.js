const authService = require('../services/authService');

async function register(req, res) {
    try {
        const { email, password } = req.body;

        const user = await authService.registerUser(
            email,
            password,
        );

        return res.status(201).json({
            user,
        });
    } catch (error) {
        if (
            error.code === 'INVALID_EMAIL' ||
            error.code === 'INVALID_PASSWORD'
        ) {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (
            error.code === 'EMAIL_ALREADY_EXISTS' ||
            error.code === 'ER_DUP_ENTRY'
        ) {
            return res.status(409).json({
                error: 'An account already exists with this email',
            });
        }

        console.error('Registration failed:', error);

        return res.status(500).json({
            error: 'Unable to create account',
        });
    }
}

module.exports = {
    register,
};