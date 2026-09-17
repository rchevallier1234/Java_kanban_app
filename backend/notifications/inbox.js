const INBOX_MAX_SIZE = 50;

function inboxKey(userId) {
    return `notifications:${userId}`;
}

async function pushNotification(redis, userId, notification) {
    const key = inboxKey(userId);
    await redis.lPush(key, JSON.stringify(notification));
    await redis.lTrim(key, 0, INBOX_MAX_SIZE - 1);
}

async function drainNotifications(redis, userId) {
    const key = inboxKey(userId);
    const [items] = await redis.multi().lRange(key, 0, -1).del(key).exec();
    return (items || []).map((item) => JSON.parse(item)).reverse();
}

module.exports = {
    INBOX_MAX_SIZE,
    inboxKey,
    pushNotification,
    drainNotifications,
};
