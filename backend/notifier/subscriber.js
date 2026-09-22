const { deserializeDomainEvent } = require('../events/deserialize');
const {
    CONSUMER_GROUPS,
    NOTIFIER_SUBSCRIBED_CHANNELS,
} = require('../events/channels');
const { handleNotifierEvent } = require('./handler');

function isClientOpen(redis) {
    return typeof redis.isOpen === 'boolean' ? redis.isOpen : false;
}

async function processIncomingMessage(message, channel, {
    handleEvent = handleNotifierEvent,
    logger = console,
    consumerGroup = CONSUMER_GROUPS.NOTIFIER,
} = {}) {
    try {
        const event = deserializeDomainEvent(message, channel);
        return await handleEvent(event, { logger, consumerGroup, channel });
    } catch (error) {
        logger.error(
            `[notifier:${consumerGroup}] failed to process event on ${channel || 'unknown-channel'}:`,
            error.message || error,
        );
        return null;
    }
}

function createNotifierSubscriber({
    redis,
    channels = NOTIFIER_SUBSCRIBED_CHANNELS,
    consumerGroup = CONSUMER_GROUPS.NOTIFIER,
    logger = console,
    handleEvent = handleNotifierEvent,
} = {}) {
    if (!redis) {
        const error = new Error('A Redis client is required');
        error.code = 'MISSING_REDIS_CLIENT';
        throw error;
    }

    if (consumerGroup === CONSUMER_GROUPS.WEBSOCKET_HANDLER) {
        const error = new Error('Notifier cannot share the WebSocket Handler consumer group');
        error.code = 'CONSUMER_GROUP_COLLISION';
        throw error;
    }

    const subscribedChannels = Object.freeze([...channels]);
    let running = false;

    async function processMessage(message, channel) {
        return processIncomingMessage(message, channel, {
            handleEvent,
            logger,
            consumerGroup,
        });
    }

    async function start() {
        if (typeof redis.connect === 'function' && !isClientOpen(redis)) {
            await redis.connect();
        }

        await redis.subscribe(subscribedChannels, (message, channel) => {
            return processMessage(message, channel);
        });

        running = true;
        logger.info(
            `[notifier:${consumerGroup}] subscribed to ${subscribedChannels.join(', ')}`,
        );
    }

    async function stop() {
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
    createNotifierSubscriber,
    processIncomingMessage,
};
