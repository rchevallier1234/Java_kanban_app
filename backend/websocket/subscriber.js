const { deserializeDomainEvent } = require('../events/deserialize');
const {
    CONSUMER_GROUPS,
    WEBSOCKET_SUBSCRIBED_CHANNELS,
} = require('../events/channels');
const { connectWithRetry } = require('../redis/client');
const { handleWebsocketEvent } = require('./handler');

function isClientOpen(redis) {
    return typeof redis.isOpen === 'boolean' ? redis.isOpen : false;
}

async function processIncomingMessage(message, channel, {
    handleEvent = handleWebsocketEvent,
    logger = console,
    consumerGroup = CONSUMER_GROUPS.WEBSOCKET_HANDLER,
} = {}) {
    try {
        const event = deserializeDomainEvent(message, channel);
        return await handleEvent(event, { logger, consumerGroup, channel });
    } catch (error) {
        logger.error(
            `[websocket:${consumerGroup}] failed to process event on ${channel || 'unknown-channel'}:`,
            error.message || error,
        );
        return null;
    }
}

function createWebsocketSubscriber({
    redis,
    channels = WEBSOCKET_SUBSCRIBED_CHANNELS,
    consumerGroup = CONSUMER_GROUPS.WEBSOCKET_HANDLER,
    logger = console,
    handleEvent = handleWebsocketEvent,
    sleepFn,
    connectRetry = connectWithRetry,
} = {}) {
    if (!redis) {
        const error = new Error('A Redis client is required');
        error.code = 'MISSING_REDIS_CLIENT';
        throw error;
    }

    if (consumerGroup === CONSUMER_GROUPS.NOTIFIER) {
        const error = new Error('WebSocket Handler cannot share the Notifier consumer group');
        error.code = 'CONSUMER_GROUP_COLLISION';
        throw error;
    }

    const subscribedChannels = Object.freeze([...channels]);
    let running = false;
    let stopping = false;

    async function processMessage(message, channel) {
        return processIncomingMessage(message, channel, {
            handleEvent,
            logger,
            consumerGroup,
        });
    }

    async function subscribeOnce() {
        if (typeof redis.connect === 'function' && !isClientOpen(redis)) {
            await redis.connect();
        }

        logger.info(`[websocket:${consumerGroup}] redis connection established`);

        await redis.subscribe(subscribedChannels, (message, channel) => {
            return processMessage(message, channel);
        });

        running = true;
        logger.info(
            `[websocket:${consumerGroup}] subscribed to ${subscribedChannels.join(', ')}`,
        );
    }

    async function start() {
        if (running) {
            return;
        }

        stopping = false;

        try {
            await connectRetry(subscribeOnce, {
                logger,
                isAborted: () => stopping,
                sleepFn,
            });
        } catch (error) {
            if (error.code === 'REDIS_CONNECT_ABORTED' || stopping) {
                return;
            }

            throw error;
        }
    }

    async function stop() {
        stopping = true;
        running = false;

        if (typeof redis.unsubscribe === 'function') {
            await redis.unsubscribe(subscribedChannels);
        }

        if (typeof redis.quit === 'function') {
            await redis.quit();
        } else if (typeof redis.disconnect === 'function') {
            await redis.disconnect();
        }
    }

    return {
        start,
        stop,
        processMessage,
        get running() {
            return running;
        },
        consumerGroup,
        channels: subscribedChannels,
    };
}

module.exports = {
    createWebsocketSubscriber,
    processIncomingMessage,
};
