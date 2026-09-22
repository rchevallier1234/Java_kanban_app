const { createRedisClient } = require('../redis/client');
const { CONSUMER_GROUPS } = require('../events/channels');
const { handleWebsocketEvent } = require('./handler');
const { createWebsocketSubscriber } = require('./subscriber');
const { createBoardRooms } = require('./rooms');

async function startWebsocketHandler({
    createRedis = createRedisClient,
    createSubscriber = createWebsocketSubscriber,
    handleEvent = handleWebsocketEvent,
    logger = console,
    consumerGroup = process.env.WEBSOCKET_CONSUMER_GROUP || CONSUMER_GROUPS.WEBSOCKET_HANDLER,
    rooms = createBoardRooms(),
} = {}) {
    const redis = createRedis({ logger });
    const subscriber = createSubscriber({
        redis,
        handleEvent: (event, context) => handleEvent(event, { rooms, ...context }),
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
            logger.error('Failed to stop websocket handler:', error);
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
    startWebsocketHandler,
    registerShutdownHandlers,
};
