const { startWebsocketHandler, registerShutdownHandlers } = require('../../websocket/run');
const { CONSUMER_GROUPS } = require('../../events/channels');
const { MockRedisSubscriber } = require('../support/mockRedis');

describe('startWebsocketHandler', () => {
    test('starts an independent subscriber on the websocket-handler consumer group', async () => {
        const redis = new MockRedisSubscriber();
        const createRedis = jest.fn(() => redis);
        const start = jest.fn().mockResolvedValue(undefined);
        const createSubscriber = jest.fn(() => ({
            start,
            stop: jest.fn(),
            consumerGroup: CONSUMER_GROUPS.WEBSOCKET_HANDLER,
        }));
        const logger = { info: jest.fn(), error: jest.fn() };

        const subscriber = await startWebsocketHandler({
            createRedis,
            createSubscriber,
            logger,
        });

        expect(createRedis).toHaveBeenCalledWith({ logger });
        expect(createSubscriber).toHaveBeenCalledWith({
            redis,
            handleEvent: expect.any(Function),
            logger,
            consumerGroup: CONSUMER_GROUPS.WEBSOCKET_HANDLER,
        });
        expect(start).toHaveBeenCalledTimes(1);
        expect(subscriber.consumerGroup).toBe(CONSUMER_GROUPS.WEBSOCKET_HANDLER);
        expect(subscriber.consumerGroup).not.toBe(CONSUMER_GROUPS.NOTIFIER);
    });

    test('honours WEBSOCKET_CONSUMER_GROUP when starting', async () => {
        const previous = process.env.WEBSOCKET_CONSUMER_GROUP;
        process.env.WEBSOCKET_CONSUMER_GROUP = 'websocket-replica';

        try {
            const redis = new MockRedisSubscriber();
            const createSubscriber = jest.fn(() => ({
                start: jest.fn().mockResolvedValue(undefined),
            }));

            await startWebsocketHandler({
                createRedis: () => redis,
                createSubscriber,
            });

            expect(createSubscriber.mock.calls[0][0].consumerGroup).toBe('websocket-replica');
        } finally {
            if (previous === undefined) {
                delete process.env.WEBSOCKET_CONSUMER_GROUP;
            } else {
                process.env.WEBSOCKET_CONSUMER_GROUP = previous;
            }
        }
    });

    test('injects board rooms into the event handler', async () => {
        const handleEvent = jest.fn();
        const rooms = { list: jest.fn(() => []) };
        const redis = new MockRedisSubscriber();

        await startWebsocketHandler({
            createRedis: () => redis,
            createSubscriber: ({ handleEvent: bound }) => {
                bound({ type: 'TaskAssigned' }, { logger: { info: jest.fn() } });
                return {
                    start: jest.fn().mockResolvedValue(undefined),
                    consumerGroup: CONSUMER_GROUPS.WEBSOCKET_HANDLER,
                };
            },
            handleEvent,
            rooms,
        });

        expect(handleEvent).toHaveBeenCalledWith(
            { type: 'TaskAssigned' },
            expect.objectContaining({ rooms }),
        );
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
    test('stops the subscriber once and exits', async () => {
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
