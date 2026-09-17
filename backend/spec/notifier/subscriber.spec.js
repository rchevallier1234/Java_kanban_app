const {
    createNotifierSubscriber,
    processIncomingMessage,
} = require('../../notifier/subscriber');
const { DOMAIN_EVENT_CHANNELS, CONSUMER_GROUPS } = require('../../events/channels');
const { MockRedisSubscriber } = require('../support/mockRedis');

describe('notifier subscriber', () => {
    let redis;
    let logger;
    let handleEvent;

    const validMessage = JSON.stringify({
        type: 'TaskAssigned',
        taskId: 'task-1',
        correlationId: 'corr-1',
        assigneeId: 'user-2',
        assignedBy: 'user-1',
        previousAssigneeId: 'user-3',
    });

    beforeEach(() => {
        redis = new MockRedisSubscriber();
        logger = {
            info: jest.fn(),
            error: jest.fn(),
        };
        handleEvent = jest.fn().mockResolvedValue({ handled: true });
    });

    test('requires a redis client', () => {
        expect(() => createNotifierSubscriber({ logger })).toThrow('A Redis client is required');
    });

    test('refuses to share the WebSocket Handler consumer group', () => {
        expect(() => createNotifierSubscriber({
            redis,
            consumerGroup: CONSUMER_GROUPS.WEBSOCKET_HANDLER,
        })).toThrow('Notifier cannot share the WebSocket Handler consumer group');
    });

    test('subscribes only to TaskAssigned on the notifier consumer group', async () => {
        const subscriber = createNotifierSubscriber({ redis, logger, handleEvent });

        await subscriber.start();

        expect(subscriber.consumerGroup).toBe('notifier');
        expect(subscriber.channels).toEqual([DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED]);
        expect(redis.subscribedChannels).toEqual([DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED]);
        expect(redis.connectCalls).toBe(1);
        expect(logger.info).toHaveBeenCalledWith(
            `[notifier:notifier] subscribed to ${DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED}`,
        );
        expect(subscriber.running).toBe(true);
    });

    test('accepts additional channels later without changing the consumer group', async () => {
        const channels = [
            DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
            DOMAIN_EVENT_CHANNELS.TASK_MOVED,
        ];
        const subscriber = createNotifierSubscriber({ redis, logger, handleEvent, channels });

        await subscriber.start();

        expect(subscriber.consumerGroup).toBe('notifier');
        expect(subscriber.channels).toEqual(channels);
        expect(redis.subscribedChannels).toEqual(channels);
    });

    test('does not reconnect when the redis client is already open', async () => {
        redis.isOpen = true;
        const subscriber = createNotifierSubscriber({ redis, logger, handleEvent });

        await subscriber.start();

        expect(redis.connectCalls).toBe(0);
    });

    test('connects when isOpen is not a boolean', async () => {
        redis.isOpen = undefined;
        const subscriber = createNotifierSubscriber({ redis, logger, handleEvent });

        await subscriber.start();

        expect(redis.connectCalls).toBe(1);
    });

    test('skips connect when the client has no connect method', async () => {
        redis.connect = undefined;
        const subscriber = createNotifierSubscriber({ redis, logger, handleEvent });

        await subscriber.start();

        expect(redis.subscribedChannels).toEqual([DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED]);
    });

    test('deserializes a TaskAssigned message and logs through the handler', async () => {
        const subscriber = createNotifierSubscriber({ redis, logger });
        await subscriber.start();

        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, validMessage);

        expect(logger.info).toHaveBeenCalledWith(
            '[notifier:notifier] event=TaskAssigned taskId=task-1 assigneeId=user-2 assignedBy=user-1 correlationId=corr-1',
        );
    });

    test('keeps processing after a malformed event (per-event try/catch)', async () => {
        const subscriber = createNotifierSubscriber({ redis, logger, handleEvent });
        await subscriber.start();

        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, '{broken');
        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, validMessage);

        expect(logger.error).toHaveBeenCalled();
        expect(handleEvent).toHaveBeenCalledTimes(1);
        expect(handleEvent.mock.calls[0][0]).toMatchObject({
            type: 'TaskAssigned',
            taskId: 'task-1',
            correlationId: 'corr-1',
        });
        expect(subscriber.running).toBe(true);
    });

    test('does not stall the loop when the event handler throws', async () => {
        handleEvent
            .mockRejectedValueOnce(new Error('smtp down'))
            .mockResolvedValueOnce({ handled: true });

        const subscriber = createNotifierSubscriber({ redis, logger, handleEvent });
        await subscriber.start();

        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, validMessage);
        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, JSON.stringify({
            type: 'TaskAssigned',
            taskId: 'task-2',
            correlationId: 'corr-2',
        }));

        expect(handleEvent).toHaveBeenCalledTimes(2);
        expect(logger.error).toHaveBeenCalledWith(
            '[notifier:notifier] failed to process event on domain.events.TaskAssigned:',
            'smtp down',
        );
        expect(handleEvent.mock.calls[1][0].taskId).toBe('task-2');
    });

    test('unsubscribes and quits redis on stop', async () => {
        const subscriber = createNotifierSubscriber({ redis, logger, handleEvent });
        await subscriber.start();
        await subscriber.stop();

        expect(redis.unsubscribeCalls).toBe(1);
        expect(redis.quitCalls).toBe(1);
        expect(subscriber.running).toBe(false);
    });

    test('falls back to disconnect when quit is unavailable', async () => {
        redis.quit = undefined;
        const subscriber = createNotifierSubscriber({ redis, logger, handleEvent });
        await subscriber.start();
        await subscriber.stop();

        expect(redis.disconnectCalls).toBe(1);
    });

    test('stop still succeeds when redis has no unsubscribe/quit/disconnect', async () => {
        redis.unsubscribe = undefined;
        redis.quit = undefined;
        redis.disconnect = undefined;
        const subscriber = createNotifierSubscriber({ redis, logger, handleEvent });
        await subscriber.start();

        await expect(subscriber.stop()).resolves.toBeUndefined();
        expect(subscriber.running).toBe(false);
    });

    test('logs a non-Error rejection without stalling later events', async () => {
        handleEvent.mockRejectedValueOnce('boom').mockResolvedValueOnce({ handled: true });
        const subscriber = createNotifierSubscriber({ redis, logger, handleEvent });
        await subscriber.start();

        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, validMessage);
        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, validMessage);

        expect(handleEvent).toHaveBeenCalledTimes(2);
        expect(logger.error).toHaveBeenCalledWith(
            '[notifier:notifier] failed to process event on domain.events.TaskAssigned:',
            'boom',
        );
    });

    test('processIncomingMessage swallows deserialization errors and returns null', async () => {
        const result = await processIncomingMessage('not-json', 'unknown-channel', { logger });

        expect(result).toBeNull();
        expect(logger.error).toHaveBeenCalled();
    });

    test('does not import the HTTP app or a websocket handler module', () => {
        jest.resetModules();
        const path = require('node:path');
        const before = new Set(Object.keys(require.cache));
        require('../../notifier/subscriber');
        const loaded = Object.keys(require.cache).filter((file) => !before.has(file));

        expect(loaded.some((file) => file.endsWith(`${path.sep}app.js`))).toBe(false);
        expect(loaded.some((file) => (
            file.includes(`${path.sep}websocket${path.sep}`)
            || file.endsWith(`${path.sep}websocket.js`)
        ))).toBe(false);
    });
});
