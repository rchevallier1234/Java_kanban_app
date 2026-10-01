const {
    createRedisClient,
    getRedisOptions,
    getReconnectDelay,
    connectWithRetry,
    bindRedisLifecycle,
    REDIS_RECONNECT_MAX_DELAY_MS,
} = require('../../redis/client');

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

    test('creates a redis client with socket options and lifecycle listeners', () => {
        const created = [];
        const on = jest.fn();
        const createClientFn = jest.fn((options) => {
            created.push(options);
            return { on };
        });
        const logger = { error: jest.fn(), info: jest.fn(), warn: jest.fn() };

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
        expect(on).toHaveBeenCalledWith('connect', expect.any(Function));
        expect(on).toHaveBeenCalledWith('ready', expect.any(Function));
        expect(on).toHaveBeenCalledWith('reconnecting', expect.any(Function));
        expect(on).toHaveBeenCalledWith('end', expect.any(Function));

        const reconnect = createClientFn.mock.calls[0][0].socket.reconnectStrategy;
        expect(reconnect(1)).toBe(50);
        expect(reconnect(100)).toBe(2000);

        const handlers = Object.fromEntries(on.mock.calls);
        handlers.error(new Error('connection refused'));
        expect(logger.error).toHaveBeenCalledWith(
            '[redis] client error:',
            'connection refused',
        );

        handlers.error('raw-failure');
        expect(logger.error).toHaveBeenCalledWith('[redis] client error:', 'raw-failure');

        handlers.connect();
        expect(logger.info).toHaveBeenCalledWith('[redis] connecting to redis:6379');

        handlers.ready();
        expect(logger.info).toHaveBeenCalledWith('[redis] connected to redis:6379');

        handlers.reconnecting();
        expect(logger.warn).toHaveBeenCalledWith('[redis] reconnecting to redis:6379');

        handlers.end();
        expect(logger.warn).toHaveBeenCalledWith('[redis] connection ended (redis:6379)');
    });

    test('reconnect strategy always returns a delay so Redis restarts do not stop the client', () => {
        for (let retries = 0; retries <= 50; retries += 1) {
            const delay = getReconnectDelay(retries);
            expect(typeof delay).toBe('number');
            expect(Number.isNaN(delay)).toBe(false);
            expect(delay).toBeGreaterThanOrEqual(0);
            expect(delay).toBeLessThanOrEqual(REDIS_RECONNECT_MAX_DELAY_MS);
        }
    });

    test('skips lifecycle listener registration when the client has no on()', () => {
        const createClientFn = jest.fn(() => ({}));

        expect(() => createRedisClient({ createClientFn })).not.toThrow();
        expect(bindRedisLifecycle({})).toEqual({});
    });

    test('skips logs when the logger does not implement the level', () => {
        const on = jest.fn();
        createRedisClient({
            host: 'redis',
            port: 6379,
            createClientFn: () => ({ on }),
            logger: {},
        });

        const handlers = Object.fromEntries(on.mock.calls);
        expect(() => handlers.error(new Error('ignored'))).not.toThrow();
        expect(() => handlers.ready()).not.toThrow();
        expect(() => handlers.reconnecting()).not.toThrow();
        expect(() => handlers.end()).not.toThrow();
        expect(() => handlers.connect()).not.toThrow();
    });
});

describe('connectWithRetry', () => {
    test('returns on the first successful connection', async () => {
        const connectFn = jest.fn().mockResolvedValue('ready');
        const sleepFn = jest.fn();

        await expect(connectWithRetry(connectFn, {
            logger: { error: jest.fn() },
            sleepFn,
        })).resolves.toBe('ready');

        expect(connectFn).toHaveBeenCalledTimes(1);
        expect(sleepFn).not.toHaveBeenCalled();
    });

    test('retries after a Redis failure then succeeds', async () => {
        const connectFn = jest.fn()
            .mockRejectedValueOnce(new Error('ECONNREFUSED'))
            .mockResolvedValueOnce('ready');
        const sleepFn = jest.fn().mockResolvedValue(undefined);
        const logger = { error: jest.fn() };

        await expect(connectWithRetry(connectFn, { logger, sleepFn }))
            .resolves.toBe('ready');

        expect(connectFn).toHaveBeenCalledTimes(2);
        expect(sleepFn).toHaveBeenCalledWith(50);
        expect(logger.error).toHaveBeenCalledWith(
            '[redis] connection failed (attempt 1), retrying in 50ms:',
            'ECONNREFUSED',
        );
    });

    test('logs a non-Error rejection and keeps retrying', async () => {
        const connectFn = jest.fn()
            .mockRejectedValueOnce('down')
            .mockResolvedValueOnce('ready');
        const sleepFn = jest.fn().mockResolvedValue(undefined);
        const logger = { error: jest.fn() };

        await expect(connectWithRetry(connectFn, { logger, sleepFn, maxDelay: 10 }))
            .resolves.toBe('ready');

        expect(logger.error).toHaveBeenCalledWith(
            '[redis] connection failed (attempt 1), retrying in 10ms:',
            'down',
        );
    });

    test('does not retry when aborted before the first attempt', async () => {
        const connectFn = jest.fn();

        await expect(connectWithRetry(connectFn, {
            logger: { error: jest.fn() },
            isAborted: () => true,
            sleepFn: jest.fn(),
        })).rejects.toMatchObject({ code: 'REDIS_CONNECT_ABORTED' });

        expect(connectFn).not.toHaveBeenCalled();
    });

    test('stops retrying when aborted after a failed attempt', async () => {
        let aborted = false;
        const connectFn = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
        const sleepFn = jest.fn(async () => {
            aborted = true;
        });

        await expect(connectWithRetry(connectFn, {
            logger: { error: jest.fn() },
            isAborted: () => aborted,
            sleepFn,
        })).rejects.toMatchObject({ code: 'REDIS_CONNECT_ABORTED' });

        expect(connectFn).toHaveBeenCalledTimes(1);
    });

    test('throws aborted when Redis fails after shutdown was requested', async () => {
        let aborted = false;
        const sleepFn = jest.fn();
        const connectFn = jest.fn(async () => {
            aborted = true;
            throw new Error('ECONNREFUSED');
        });

        await expect(connectWithRetry(connectFn, {
            logger: {},
            isAborted: () => aborted,
            sleepFn,
        })).rejects.toMatchObject({
            code: 'REDIS_CONNECT_ABORTED',
            cause: expect.any(Error),
        });

        expect(connectFn).toHaveBeenCalledTimes(1);
        expect(sleepFn).not.toHaveBeenCalled();
    });

    test('retries even when the logger has no error method', async () => {
        const connectFn = jest.fn()
            .mockRejectedValueOnce(new Error('x'))
            .mockResolvedValueOnce('ok');

        await expect(connectWithRetry(connectFn, {
            logger: {},
            sleepFn: async () => {},
        })).resolves.toBe('ok');

        expect(connectFn).toHaveBeenCalledTimes(2);
    });

    test('falls back to defaultSleep when sleepFn is not a function', async () => {
        const connectFn = jest.fn()
            .mockRejectedValueOnce(new Error('down'))
            .mockResolvedValueOnce('ok');

        await expect(connectWithRetry(connectFn, {
            logger: { error: jest.fn() },
            sleepFn: null,
            maxDelay: 1,
        })).resolves.toBe('ok');

        expect(connectFn).toHaveBeenCalledTimes(2);
    });
});
