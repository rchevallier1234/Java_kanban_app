const { startWebsocketHandler, registerShutdownHandlers } = require('../../websocket/run');
const { CONSUMER_GROUPS } = require('../../events/channels');
const { MockRedisSubscriber } = require('../support/mockRedis');

function fakeDatabase(calls = []) {
    return {
        init: jest.fn(async () => {
            calls.push('db.init');
        }),
        teardown: jest.fn(async () => {
            calls.push('db.teardown');
        }),
        getPool: jest.fn(() => ({})),
    };
}

function fakeServer(calls = []) {
    return {
        start: jest.fn(async () => {
            calls.push('server.start');
            return 0;
        }),
        stop: jest.fn(async () => {
            calls.push('server.stop');
        }),
        port: 0,
    };
}

function fakeSubscriber(calls = [], overrides = {}) {
    return {
        start: jest.fn(async () => {
            calls.push('subscriber.start');
        }),
        stop: jest.fn(async () => {
            calls.push('subscriber.stop');
        }),
        consumerGroup: CONSUMER_GROUPS.WEBSOCKET_HANDLER,
        ...overrides,
    };
}

describe('startWebsocketHandler', () => {
    let logger;

    beforeEach(() => {
        logger = { info: jest.fn(), error: jest.fn() };
    });

    test('inits the database, starts the server then an independent subscriber', async () => {
        const calls = [];
        const redis = new MockRedisSubscriber();
        const createRedis = jest.fn(() => redis);
        const subscriber = fakeSubscriber(calls);
        const createSubscriber = jest.fn(() => subscriber);
        const server = fakeServer(calls);
        const createServer = jest.fn(() => server);
        const database = fakeDatabase(calls);
        const rooms = { list: jest.fn(() => []) };

        const handler = await startWebsocketHandler({
            createRedis,
            createSubscriber,
            createServer,
            database,
            logger,
            rooms,
            port: 0,
        });

        expect(calls).toEqual(['db.init', 'server.start', 'subscriber.start']);
        expect(createServer).toHaveBeenCalledWith({
            port: 0,
            rooms,
            logger,
            authorizeProject: expect.any(Function),
        });
        expect(createRedis).toHaveBeenCalledWith({ logger });
        expect(createSubscriber).toHaveBeenCalledWith({
            redis,
            handleEvent: expect.any(Function),
            logger,
            consumerGroup: CONSUMER_GROUPS.WEBSOCKET_HANDLER,
        });
        expect(handler).toMatchObject({ server, subscriber, rooms });
        expect(handler.consumerGroup).toBe(CONSUMER_GROUPS.WEBSOCKET_HANDLER);
        expect(handler.consumerGroup).not.toBe(CONSUMER_GROUPS.NOTIFIER);
    });

    test('authorizes project subscriptions through the injected database', async () => {
        const execute = jest.fn()
            .mockResolvedValueOnce([[{ id: 'p1', current_user_role: 'MEMBER' }]])
            .mockResolvedValueOnce([[]]);
        const database = fakeDatabase();
        database.getPool.mockReturnValue({ execute });
        const createServer = jest.fn(() => fakeServer());

        await startWebsocketHandler({
            createRedis: () => new MockRedisSubscriber(),
            createSubscriber: () => fakeSubscriber(),
            createServer,
            database,
            logger,
        });

        const { authorizeProject } = createServer.mock.calls[0][0];
        await expect(authorizeProject('p1', 'u1')).resolves.toBe(true);
        await expect(authorizeProject('p1', 'intruder')).resolves.toBe(false);
        expect(execute.mock.calls[0][1]).toEqual(['u1', 'u1', 'p1', 'u1']);
    });

    test('honours WEBSOCKET_CONSUMER_GROUP and WEBSOCKET_PORT when starting', async () => {
        const previousGroup = process.env.WEBSOCKET_CONSUMER_GROUP;
        const previousPort = process.env.WEBSOCKET_PORT;
        process.env.WEBSOCKET_CONSUMER_GROUP = 'websocket-replica';
        process.env.WEBSOCKET_PORT = '4555';

        try {
            const createSubscriber = jest.fn(() => ({
                start: jest.fn().mockResolvedValue(undefined),
            }));
            const createServer = jest.fn(() => fakeServer());

            const handler = await startWebsocketHandler({
                createRedis: () => new MockRedisSubscriber(),
                createSubscriber,
                createServer,
                database: fakeDatabase(),
                logger,
            });

            expect(createSubscriber.mock.calls[0][0].consumerGroup).toBe('websocket-replica');
            expect(handler.consumerGroup).toBe('websocket-replica');
            expect(createServer.mock.calls[0][0].port).toBe(4555);
        } finally {
            for (const [name, value] of [
                ['WEBSOCKET_CONSUMER_GROUP', previousGroup],
                ['WEBSOCKET_PORT', previousPort],
            ]) {
                if (value === undefined) {
                    delete process.env[name];
                } else {
                    process.env[name] = value;
                }
            }
        }
    });

    test('injects board rooms into the event handler', async () => {
        const handleEvent = jest.fn();
        const rooms = { list: jest.fn(() => []) };

        await startWebsocketHandler({
            createRedis: () => new MockRedisSubscriber(),
            createSubscriber: ({ handleEvent: bound }) => {
                bound({ type: 'TaskAssigned' }, { logger: { info: jest.fn() } });
                return fakeSubscriber();
            },
            createServer: () => fakeServer(),
            database: fakeDatabase(),
            handleEvent,
            logger,
            rooms,
        });

        expect(handleEvent).toHaveBeenCalledWith(
            { type: 'TaskAssigned' },
            expect.objectContaining({ rooms }),
        );
    });

    test('stop() closes the server, the subscriber then the database', async () => {
        const calls = [];

        const handler = await startWebsocketHandler({
            createRedis: () => new MockRedisSubscriber(),
            createSubscriber: () => fakeSubscriber(calls),
            createServer: () => fakeServer(calls),
            database: fakeDatabase(calls),
            logger,
        });
        calls.length = 0;

        await handler.stop();

        expect(calls).toEqual(['server.stop', 'subscriber.stop', 'db.teardown']);
    });

    test('stop() keeps closing resources when one of them fails', async () => {
        const calls = [];
        const server = fakeServer(calls);
        server.stop.mockRejectedValue(new Error('server stuck'));

        const handler = await startWebsocketHandler({
            createRedis: () => new MockRedisSubscriber(),
            createSubscriber: () => fakeSubscriber(calls),
            createServer: () => server,
            database: fakeDatabase(calls),
            logger,
        });
        calls.length = 0;

        await expect(handler.stop()).resolves.toBeUndefined();
        expect(calls).toEqual(['subscriber.stop', 'db.teardown']);
        expect(logger.error).toHaveBeenCalledWith(
            'Failed to stop websocket server:',
            expect.any(Error),
        );
    });

    test('tears the database down when the server cannot listen', async () => {
        const calls = [];
        const server = fakeServer(calls);
        server.start.mockRejectedValue(new Error('EADDRINUSE'));
        const createRedis = jest.fn();

        await expect(startWebsocketHandler({
            createRedis,
            createServer: () => server,
            database: fakeDatabase(calls),
            logger,
        })).rejects.toThrow('EADDRINUSE');

        expect(calls).toEqual(['db.init', 'db.teardown']);
        expect(createRedis).not.toHaveBeenCalled();
    });

    test('closes the server and database when the subscriber fails to start', async () => {
        const calls = [];
        const subscriber = fakeSubscriber(calls);
        subscriber.start.mockRejectedValue(new Error('redis down'));

        await expect(startWebsocketHandler({
            createRedis: () => new MockRedisSubscriber(),
            createSubscriber: () => subscriber,
            createServer: () => fakeServer(calls),
            database: fakeDatabase(calls),
            logger,
        })).rejects.toThrow('redis down');

        expect(calls).toEqual(['db.init', 'server.start', 'server.stop', 'db.teardown']);
    });

    test('does not start anything when the database cannot be initialized', async () => {
        const database = fakeDatabase();
        database.init.mockRejectedValue(new Error('mysql down'));
        const createServer = jest.fn();

        await expect(startWebsocketHandler({
            createServer,
            database,
            logger,
        })).rejects.toThrow('mysql down');
        expect(createServer).not.toHaveBeenCalled();
    });

    test('entrypoint does not start the REST API', () => {
        const fs = require('node:fs');
        const source = fs.readFileSync(require.resolve('../../websocket.js'), 'utf8');

        expect(source).not.toMatch(/require\('\.\/app'\)/);
        expect(source).not.toMatch(/require\('\.\/index'\)/);
        expect(source).toContain('startWebsocketHandler');
    });
});

describe('registerShutdownHandlers', () => {
    test('stops the handler once and exits', async () => {
        const stop = jest.fn().mockResolvedValue(undefined);
        const handlers = {};
        const processRef = {
            on: jest.fn((signal, handler) => {
                handlers[signal] = handler;
            }),
            exit: jest.fn(),
        };
        const logger = { error: jest.fn() };

        registerShutdownHandlers({ stop }, { logger, processRef });

        expect(processRef.on).toHaveBeenCalledWith('SIGINT', expect.any(Function));
        expect(processRef.on).toHaveBeenCalledWith('SIGTERM', expect.any(Function));
        expect(processRef.on).toHaveBeenCalledWith('SIGUSR2', expect.any(Function));

        await handlers.SIGINT();
        await handlers.SIGTERM();

        expect(stop).toHaveBeenCalledTimes(1);
        expect(processRef.exit).toHaveBeenCalledWith(0);
    });

    test('logs stop failures then still exits', async () => {
        const stop = jest.fn().mockRejectedValue(new Error('quit failed'));
        const handlers = {};
        const processRef = {
            on: jest.fn((signal, handler) => {
                handlers[signal] = handler;
            }),
            exit: jest.fn(),
        };
        const logger = { error: jest.fn() };

        registerShutdownHandlers({ stop }, { logger, processRef });
        await handlers.SIGTERM();

        expect(logger.error).toHaveBeenCalledWith(
            'Failed to stop websocket handler:',
            expect.any(Error),
        );
        expect(processRef.exit).toHaveBeenCalledWith(0);
    });
});
