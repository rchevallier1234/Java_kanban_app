const { createRedisClient } = require('../redis/client');
const { CONSUMER_GROUPS } = require('../events/channels');
const { handleWebsocketEvent } = require('./handler');
const { createWebsocketSubscriber } = require('./subscriber');
const { createBoardRooms } = require('./rooms');
const { createWebsocketServer, createProjectAuthorizer } = require('./server');

async function stopQuietly(label, stopFn, logger) {
    try {
        await stopFn();
    } catch (error) {
        logger.error(`Failed to stop websocket ${label}:`, error);
    }
}

async function startWebsocketHandler({
    createRedis = createRedisClient,
    createSubscriber = createWebsocketSubscriber,
    createServer = createWebsocketServer,
    handleEvent = handleWebsocketEvent,
    database = require('../db'),
    logger = console,
    consumerGroup = process.env.WEBSOCKET_CONSUMER_GROUP || CONSUMER_GROUPS.WEBSOCKET_HANDLER,
    rooms = createBoardRooms(),
    port = Number(process.env.WEBSOCKET_PORT || 3002),
} = {}) {
    await database.init();

    const server = createServer({
        port,
        rooms,
        logger,
        authorizeProject: createProjectAuthorizer({ database }),
    });

    try {
        await server.start();
    } catch (error) {
        await stopQuietly('database', () => database.teardown(), logger);
        throw error;
    }

    const redis = createRedis({ logger });
    const subscriber = createSubscriber({
        redis,
        handleEvent: (event, context) => handleEvent(event, { rooms, ...context }),
        logger,
        consumerGroup,
    });

    try {
        await subscriber.start();
    } catch (error) {
        await stopQuietly('server', () => server.stop(), logger);
        await stopQuietly('database', () => database.teardown(), logger);
        throw error;
    }

    async function stop() {
        await stopQuietly('server', () => server.stop(), logger);
        await stopQuietly('subscriber', () => subscriber.stop(), logger);
        await stopQuietly('database', () => database.teardown(), logger);
    }

    return {
        server,
        subscriber,
        rooms,
        consumerGroup: subscriber.consumerGroup ?? consumerGroup,
        stop,
    };
}

function registerShutdownHandlers(handler, {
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
            await handler.stop();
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
