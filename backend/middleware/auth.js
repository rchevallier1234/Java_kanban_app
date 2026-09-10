const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
    const token =
        req.cookies &&
        req.cookies.access_token;

    if (!token) {
        return res.status(401).json({
            error: 'Unauthorized: Authentication required',
        });
    }

    try {
        const payload = jwt.verify(
            token,
            process.env.JWT_SECRET,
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