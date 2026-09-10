const tokenService = require('../services/tokenService');

function requireAuth(req, res, next) {
    const token = req.cookies.access_token;

    if (!token) {
        return res.status(401).json({
            error: 'Authentication required',
        });
    }

    try {
        const payload = tokenService.verifyAccessToken(token);

        req.auth = {
            userId: payload.sub,
        };
        req.user = {
            id: payload.sub,
        };

        return next();
    } catch {
        return res.status(401).json({
            error: 'Invalid or expired authentication token',
        });
    }
}

module.exports = requireAuth;