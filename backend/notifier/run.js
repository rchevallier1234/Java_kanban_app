const { createRedisClient } = require('../redis/client');
const { CONSUMER_GROUPS } = require('../events/channels');
const { handleNotifierEvent } = require('./handler');
const { createNotifierSubscriber } = require('./subscriber');
const { pushNotification } = require('../notifications/inbox');

async function startNotifier({
    createRedis = createRedisClient,
    createSubscriber = createNotifierSubscriber,
    handleEvent = handleNotifierEvent,
    logger = console,
    consumerGroup = process.env.NOTIFIER_CONSUMER_GROUP || CONSUMER_GROUPS.NOTIFIER,
} = {}) {
    const redis = createRedis({ logger });
    const inboxRedis = createRedis({ logger });
    await inboxRedis.connect();

    const inbox = (userId, notification) => pushNotification(inboxRedis, userId, notification);
    const subscriber = createSubscriber({
        redis,
        handleEvent: (event, context) => handleEvent(event, { ...context, inbox }),
        logger,
        consumerGroup,
    });

    await subscriber.start();
    return subscriber;
}

function registerShutdownHandlers(subscriber, {
    logger = console,
    processRef = process,
} = {}) {
    let stopping = false;

    async function shutdown() {
        if (stopping) {
            return;
        }

        stopping = true;

        try {
            await subscriber.stop();
        } catch (error) {
            logger.error('Failed to stop notifier:', error);
        } finally {
            processRef.exit(0);
        }
    }

    processRef.on('SIGINT', shutdown);
    processRef.on('SIGTERM', shutdown);
    processRef.on('SIGUSR2', shutdown);

    return shutdown;
}

module.exports = {
    startNotifier,
    registerShutdownHandlers,
};
