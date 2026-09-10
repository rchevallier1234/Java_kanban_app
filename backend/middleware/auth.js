const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
    if (req.user && req.user.id) {
        req.auth = req.auth || { userId: req.user.id };
        return next();
    }

    const headerUserId = req.headers['x-user-id'] || req.headers['authorization']?.replace(/^Bearer\s+/i, '');
    if (headerUserId) {
        if (typeof headerUserId !== 'string' || headerUserId.trim() === '') {
            return res.status(401).json({
                error: 'Unauthorized: Authentication required',
            });
        }
        req.user = { id: headerUserId.trim() };
        req.auth = { userId: headerUserId.trim() };
        return next();
    }

    const token =
        req.cookies &&
        req.cookies.access_token;

    if (!token) {
        return res.status(401).json({
            error: 'Unauthorized: Authentication required',
        });
    }

    try {
        const secret = process.env.JWT_SECRET || 'dev-secret-key-fallback';
        const payload = jwt.verify(
            token,
            secret,
        );

        const userId =
            payload.userId ||
            payload.id ||
            payload.sub;

        if (!userId) {
            return res.status(401).json({
                error: 'Unauthorized: Invalid token',
            });
        }

        req.user = {
            id: userId,
            email: payload.email || '',
        };
        req.auth = {
            userId: userId,
        };

        return next();
    } catch (error) {
        return res.status(401).json({
            error: 'Unauthorized: Invalid or expired token',
        });
    }
}

module.exports = {
    requireAuth,
};