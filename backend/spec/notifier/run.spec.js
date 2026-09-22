const { startNotifier, registerShutdownHandlers } = require('../../notifier/run');
const { CONSUMER_GROUPS } = require('../../events/channels');
const { MockRedisSubscriber } = require('../support/mockRedis');

describe('startNotifier', () => {
    test('starts an independent subscriber on the notifier consumer group', async () => {
        const redis = new MockRedisSubscriber();
        const createRedis = jest.fn(() => redis);
        const start = jest.fn().mockResolvedValue(undefined);
        const createSubscriber = jest.fn(() => ({
            start,
            stop: jest.fn(),
            consumerGroup: CONSUMER_GROUPS.NOTIFIER,
        }));
        const logger = { info: jest.fn(), error: jest.fn() };

        const subscriber = await startNotifier({
            createRedis,
            createSubscriber,
            logger,
        });

        expect(createRedis).toHaveBeenCalledWith({ logger });
        expect(createSubscriber).toHaveBeenCalledWith({
            redis,
            handleEvent: expect.any(Function),
            logger,
            consumerGroup: CONSUMER_GROUPS.NOTIFIER,
        });
        expect(start).toHaveBeenCalledTimes(1);
        expect(subscriber.consumerGroup).toBe(CONSUMER_GROUPS.NOTIFIER);
        expect(subscriber.consumerGroup).not.toBe(CONSUMER_GROUPS.WEBSOCKET_HANDLER);
    });

    test('honours NOTIFIER_CONSUMER_GROUP when starting', async () => {
        const previous = process.env.NOTIFIER_CONSUMER_GROUP;
        process.env.NOTIFIER_CONSUMER_GROUP = 'notifier-replica';

        try {
            const redis = new MockRedisSubscriber();
            const createSubscriber = jest.fn(() => ({
                start: jest.fn().mockResolvedValue(undefined),
            }));

            await startNotifier({
                createRedis: () => redis,
                createSubscriber,
            });

            expect(createSubscriber.mock.calls[0][0].consumerGroup).toBe('notifier-replica');
        } finally {
            if (previous === undefined) {
                delete process.env.NOTIFIER_CONSUMER_GROUP;
            } else {
                process.env.NOTIFIER_CONSUMER_GROUP = previous;
            }
        }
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
            'Failed to stop notifier:',
            expect.any(Error),
        );
        expect(processRef.exit).toHaveBeenCalledWith(0);
    });
});
