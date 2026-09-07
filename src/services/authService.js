const crypto = require('node:crypto');
const db = require('../db');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateEmail(email) {
    return (
        typeof email === 'string' &&
        EMAIL_PATTERN.test(email.trim())
    );
}

function validatePassword(password) {
    return (
        typeof password === 'string' &&
        password.length >= 12
    );
}

async function registerUser(email, password) {
    if (!validateEmail(email)) {
        const error = new Error('A valid email is required');
        error.code = 'INVALID_EMAIL';
        throw error;
    }

    if (!validatePassword(password)) {
        const error = new Error(
            'Password must contain at least 12 characters',
        );
        error.code = 'INVALID_PASSWORD';
        throw error;
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await db.getUserByEmail(
        normalizedEmail,
    );

    if (existingUser) {
        const error = new Error(
            'An account already exists with this email',
        );
        error.code = 'EMAIL_ALREADY_EXISTS';
        throw error;
    }

    return db.createUser({
        id: crypto.randomUUID(),
        email: normalizedEmail,
        password,
    });
}

async function loginUser(email, password) {
    if (!validateEmail(email)) {
        const error = new Error('Invalid email or password');
        error.code = 'INVALID_CREDENTIALS';
        throw error;
    }

    if (typeof password !== 'string' || !password) {
        const error = new Error('Invalid email or password');
        error.code = 'INVALID_CREDENTIALS';
        throw error;
    }

    const user = await db.authenticateUser(
        email.trim().toLowerCase(),
        password,
    );

    if (!user) {
        const error = new Error('Invalid email or password');
        error.code = 'INVALID_CREDENTIALS';
        throw error;
    }

    return user;
}

module.exports = {
    registerUser,
    loginUser,
};