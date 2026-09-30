const { randomUUID } = require('node:crypto');
const { createRedisClient } = require('../redis/client');
const { channelForType } = require('./channels');
const { EVENT_TYPES } = require('./types');
const { normalizeSocketId } = require('./socketId');
const logger = require('../logger');

const redisLogger = {
    info: (...args) => logger.info(args.join(' ')),
    warn: (...args) => logger.warn(args.join(' ')),
    error: (...args) => logger.error(args.join(' ')),
};

let client = null;
let injected = false;
let connecting = null;

function isDisabled() {
    return process.env.NODE_ENV === 'test' && !injected;
}

async function getClient() {
    if (!client) {
        client = createRedisClient({ logger: redisLogger });
    }

    if (!connecting && client.isOpen === false && typeof client.connect === 'function') {
        connecting = client.connect().finally(() => {
            connecting = null;
        });
    }

    if (connecting) {
        await connecting;
    }

    return client;
}

function optionalId(value) {
    return value == null ? null : String(value);
}

function buildEnvelope(type, { projectId, payload = {}, ...extra } = {}, context = {}) {
    return {
        type,
        eventId: randomUUID(),
        correlationId: context.correlationId || randomUUID(),
        projectId: optionalId(projectId),
        actorId: optionalId(context.actorId),
        socketId: normalizeSocketId(context.socketId),
        occurredAt: new Date().toISOString(),
        payload,
        ...(type === EVENT_TYPES.TASK_ASSIGNED ? extra : {}),
    };
}

async function publishDomainEvent(type, data = {}, context = {}) {
    if (isDisabled()) {
        return null;
    }

    let envelope;
    try {
        envelope = buildEnvelope(type, data, context);
        const redis = await getClient();
        await redis.publish(channelForType(type), JSON.stringify(envelope));
        return envelope;
    } catch (error) {
        logger.error('Failed to publish domain event', {
            error,
            type,
            eventId: envelope?.eventId,
            correlationId: envelope?.correlationId,
            projectId: envelope?.projectId,
        });
        return null;
    }
}

function setPublisherClient(nextClient) {
    client = nextClient || null;
    injected = Boolean(nextClient);
    connecting = null;
}

async function closePublisher() {
    const current = client;
    client = null;
    injected = false;
    connecting = null;

    if (!current || current.isOpen === false) {
        return;
    }

    try {
        if (typeof current.quit === 'function') {
            await current.quit();
        } else if (typeof current.disconnect === 'function') {
            await current.disconnect();
        }
    } catch (error) {
        logger.error('Failed to close event publisher', { error });
    }
}

module.exports = {
    publishDomainEvent,
    buildEnvelope,
    setPublisherClient,
    closePublisher,
};
