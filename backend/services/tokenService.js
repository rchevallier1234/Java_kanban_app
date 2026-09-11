const jwt = require('jsonwebtoken');

function getJwtSecret() {
    const secret = process.env.JWT_SECRET || (process.env.NODE_ENV !== 'production' ? 'dev-jwt-secret-fallback' : undefined);

    if (!secret) {
        throw new Error('JWT_SECRET is required');
    }

    return secret;
}

function createAccessToken(user) {
    return jwt.sign(
        {},
        getJwtSecret(),
        {
            algorithm: 'HS256',
            subject: user.id,
            issuer: 'todo-app',
            audience: 'todo-app-web',
            expiresIn: process.env.JWT_EXPIRES_IN || '1h',
        },
    );
}

function verifyAccessToken(token) {
    return jwt.verify(
        token,
        getJwtSecret(),
        {
            algorithms: ['HS256'],
            issuer: 'todo-app',
            audience: 'todo-app-web',
        },
    );
}

module.exports = {
    createAccessToken,
    verifyAccessToken,
};