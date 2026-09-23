const { createClient } = require('redis');

function getRedisOptions(overrides = {}) {
    return {
        host: overrides.host || process.env.REDIS_HOST || '127.0.0.1',
        port: Number(overrides.port || process.env.REDIS_PORT || 6379),
    };
}

function createRedisClient(overrides = {}) {
    const { host, port } = getRedisOptions(overrides);
    const factory = overrides.createClientFn || createClient;

    const client = factory({
        socket: {
            host,
            port,
            reconnectStrategy: (retries) => Math.min(retries * 50, 2000),
        },
    });

    if (typeof client.on === 'function') {
        client.on('error', (error) => {
            const logger = overrides.logger || console;
            logger.error('[redis] client error:', error.message || error);
        });
    }

    return client;
}

module.exports = {
    createRedisClient,
    getRedisOptions,
};
