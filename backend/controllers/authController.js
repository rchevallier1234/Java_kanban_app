const authService = require('../services/authService');
const tokenService = require('../services/tokenService');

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

const AUTH_COOKIE = 'access_token';
const COOKIE_MAX_AGE = 24 * 60 * 60 * 1000;

function getCookieOptions() {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: COOKIE_MAX_AGE,
        path: '/',
    };
}

async function login(req, res) {
    try {
        const { email, password } = req.body;

        const user = await authService.loginUser(
            email,
            password,
        );

        const token = tokenService.createAccessToken(user);

        res.cookie(
            AUTH_COOKIE,
            token,
            getCookieOptions(),
        );

        return res.status(200).json({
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

        if (error.code === 'INVALID_CREDENTIALS') {
            return res.status(401).json({
                error: 'Invalid email or password',
            });
        }

        console.error('Login failed:', error);

        return res.status(500).json({
            error: 'Unable to log in',
        });
    }
}

function logout(req, res) {
    res.clearCookie(AUTH_COOKIE, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
    });

    return res.status(204).send();
}

module.exports = {
    register,
    login,
    logout,
};