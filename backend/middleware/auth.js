async function requireAuth(req, res, next) {
    if (req.user && req.user.id) {
        return next();
    }

    const userId = req.headers['x-user-id'] || req.headers['authorization']?.replace(/^Bearer\s+/i, '');

    if (!userId || typeof userId !== 'string' || userId.trim() === '') {
        return res.status(401).json({
            error: 'Unauthorized: Authentication required',
        });
    }

    req.user = { id: userId.trim() };
    next();
}

module.exports = {
    requireAuth,
};
