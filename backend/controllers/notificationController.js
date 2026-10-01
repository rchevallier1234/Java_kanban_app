const { createRedisClient } = require('../redis/client');
const { drainNotifications } = require('../notifications/inbox');
const logger = require('../logger');

let client = null;
let connecting = null;

async function getRedisClient() {
    if (!process.env.REDIS_HOST) {
        return null;
    }
    if (!client) {
        client = createRedisClient({ logger: console });
    }
    if (!client.isOpen) {
        connecting = connecting || client.connect().finally(() => {
            connecting = null;
        });
        await connecting;
    }
    return client;
}

async function list(req, res, { getRedis = getRedisClient } = {}) {
    res.set('Cache-Control', 'no-store');

    try {
        const userId = (req.auth && req.auth.userId) || (req.user && req.user.id);
        const redis = await getRedis();
        if (!redis) {
            return res.status(200).json([]);
        }

        const notifications = await drainNotifications(redis, userId);
        return res.status(200).json(notifications);
    } catch (error) {
        logger.error('Failed to fetch notifications', { error });
        return res.status(500).json({
            error: 'Failed to fetch notifications',
        });
    }
}

module.exports = {
    list,
};
