const { createRedisClient, getRedisOptions } = require('../../redis/client');

describe('redis client factory', () => {
    const originalHost = process.env.REDIS_HOST;
    const originalPort = process.env.REDIS_PORT;

    afterEach(() => {
        if (originalHost === undefined) {
            delete process.env.REDIS_HOST;
        } else {
            process.env.REDIS_HOST = originalHost;
        }

        if (originalPort === undefined) {
            delete process.env.REDIS_PORT;
        } else {
            process.env.REDIS_PORT = originalPort;
        }
    });

    test('defaults to localhost:6379', () => {
        delete process.env.REDIS_HOST;
        delete process.env.REDIS_PORT;

        expect(getRedisOptions()).toEqual({ host: '127.0.0.1', port: 6379 });
    });

    test('reads host and port from the environment', () => {
        process.env.REDIS_HOST = 'redis.internal';
        process.env.REDIS_PORT = '6380';

        expect(getRedisOptions()).toEqual({ host: 'redis.internal', port: 6380 });
    });

    test('explicit options override the environment', () => {
        process.env.REDIS_HOST = 'redis.internal';
        process.env.REDIS_PORT = '6380';

        expect(getRedisOptions({ host: 'override', port: 7000 })).toEqual({
            host: 'override',
            port: 7000,
        });
    });

    test('creates a redis client with socket options and an error listener', () => {
        const created = [];
        const on = jest.fn();
        const createClientFn = jest.fn((options) => {
            created.push(options);
            return { on };
        });
        const logger = { error: jest.fn() };

        const client = createRedisClient({
            host: 'redis',
            port: 6379,
            createClientFn,
            logger,
        });

        expect(client).toEqual({ on });
        expect(createClientFn).toHaveBeenCalledWith({
            socket: {
                host: 'redis',
                port: 6379,
                reconnectStrategy: expect.any(Function),
            },
        });
        expect(on).toHaveBeenCalledWith('error', expect.any(Function));

        const reconnect = createClientFn.mock.calls[0][0].socket.reconnectStrategy;
        expect(reconnect(1)).toBe(50);
        expect(reconnect(100)).toBe(2000);

        const errorHandler = on.mock.calls[0][1];
        errorHandler(new Error('connection refused'));
        expect(logger.error).toHaveBeenCalledWith(
            '[redis] client error:',
            'connection refused',
        );

        errorHandler('raw-failure');
        expect(logger.error).toHaveBeenCalledWith('[redis] client error:', 'raw-failure');
    });

    test('skips error listener registration when the client has no on()', () => {
        const createClientFn = jest.fn(() => ({}));

        expect(() => createRedisClient({ createClientFn })).not.toThrow();
    });
});
