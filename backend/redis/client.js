const { createClient } = require('redis');

const REDIS_RECONNECT_MAX_DELAY_MS = 2000;

function getRedisOptions(overrides = {}) {
    return {
        host: overrides.host || process.env.REDIS_HOST || '127.0.0.1',
        port: Number(overrides.port || process.env.REDIS_PORT || 6379),
    };
}

function getReconnectDelay(retries, maxDelay = REDIS_RECONNECT_MAX_DELAY_MS) {
    return Math.min(retries * 50, maxDelay);
}

function defaultSleep(ms) {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}

function emitLog(logger, level, ...args) {
    if (logger && typeof logger[level] === 'function') {
        logger[level](...args);
    }
}

function bindRedisLifecycle(client, { host, port, logger = console } = {}) {
    if (typeof client.on !== 'function') {
        return client;
    }

    client.on('error', (error) => {
        emitLog(logger, 'error', '[redis] client error:', error.message || error);
    });

    client.on('connect', () => {
        emitLog(logger, 'info', `[redis] connecting to ${host}:${port}`);
    });

    client.on('ready', () => {
        emitLog(logger, 'info', `[redis] connected to ${host}:${port}`);
    });

    client.on('reconnecting', () => {
        emitLog(logger, 'warn', `[redis] reconnecting to ${host}:${port}`);
    });

    client.on('end', () => {
        emitLog(logger, 'warn', `[redis] connection ended (${host}:${port})`);
    });

    return client;
}

function createRedisClient(overrides = {}) {
    const { host, port } = getRedisOptions(overrides);
    const factory = overrides.createClientFn || createClient;
    const logger = overrides.logger || console;

    const client = factory({
        socket: {
            host,
            port,
            reconnectStrategy: (retries) => getReconnectDelay(retries),
        },
    });

    bindRedisLifecycle(client, { host, port, logger });

    return client;
}

async function connectWithRetry(connectFn, {
    logger = console,
    isAborted = () => false,
    sleepFn = defaultSleep,
    maxDelay = REDIS_RECONNECT_MAX_DELAY_MS,
} = {}) {
    const wait = typeof sleepFn === 'function' ? sleepFn : defaultSleep;
    let attempt = 0;

    while (!isAborted()) {
        try {
            return await connectFn();
        } catch (error) {
            if (isAborted()) {
                const aborted = new Error('Redis connection aborted');
                aborted.code = 'REDIS_CONNECT_ABORTED';
                aborted.cause = error;
                throw aborted;
            }

            attempt += 1;
            const delay = getReconnectDelay(attempt, maxDelay);
            emitLog(
                logger,
                'error',
                `[redis] connection failed (attempt ${attempt}), retrying in ${delay}ms:`,
                error.message || error,
            );
            await wait(delay);
        }
    }

    const aborted = new Error('Redis connection aborted');
    aborted.code = 'REDIS_CONNECT_ABORTED';
    throw aborted;
}

module.exports = {
    createRedisClient,
    getRedisOptions,
    getReconnectDelay,
    connectWithRetry,
    bindRedisLifecycle,
    REDIS_RECONNECT_MAX_DELAY_MS,
};
