const {
    createWebsocketSubscriber,
    processIncomingMessage,
} = require('../../websocket/subscriber');
const {
    DOMAIN_EVENT_CHANNELS,
    CONSUMER_GROUPS,
    WEBSOCKET_SUBSCRIBED_CHANNELS,
} = require('../../events/channels');
const { MockRedisSubscriber } = require('../support/mockRedis');

describe('websocket subscriber', () => {
    let redis;
    let logger;
    let handleEvent;
    let sleepFn;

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
        sleepFn = jest.fn().mockResolvedValue(undefined);
    });

    test('requires a redis client', () => {
        expect(() => createWebsocketSubscriber({ logger })).toThrow('A Redis client is required');
    });

    test('refuses to share the Notifier consumer group', () => {
        expect(() => createWebsocketSubscriber({
            redis,
            consumerGroup: CONSUMER_GROUPS.NOTIFIER,
        })).toThrow('WebSocket Handler cannot share the Notifier consumer group');
    });

    test('subscribes to every board event channel on the websocket-handler consumer group', async () => {
        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent });

        await subscriber.start();

        expect(subscriber.consumerGroup).toBe('websocket-handler');
        expect(subscriber.channels).toEqual([...WEBSOCKET_SUBSCRIBED_CHANNELS]);
        expect(redis.subscribedChannels).toEqual([...WEBSOCKET_SUBSCRIBED_CHANNELS]);
        expect(subscriber.channels).toEqual(expect.arrayContaining([
            DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
            'domain.events.TaskMoved',
            'domain.events.ColumnCreated',
            'domain.events.MemberRemoved',
        ]));
        expect(redis.connectCalls).toBe(1);
        expect(logger.info).toHaveBeenCalledWith(
            '[websocket:websocket-handler] redis connection established',
        );
        expect(logger.info).toHaveBeenCalledWith(
            `[websocket:websocket-handler] subscribed to ${WEBSOCKET_SUBSCRIBED_CHANNELS.join(', ')}`,
        );
        expect(subscriber.running).toBe(true);
    });

    test('accepts additional channels later without changing the consumer group', async () => {
        const channels = [
            DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
            DOMAIN_EVENT_CHANNELS.TASK_MOVED,
        ];
        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent, channels });

        await subscriber.start();

        expect(subscriber.consumerGroup).toBe('websocket-handler');
        expect(subscriber.channels).toEqual(channels);
        expect(redis.subscribedChannels).toEqual(channels);
    });

    test('does not reconnect when the redis client is already open', async () => {
        redis.isOpen = true;
        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent });

        await subscriber.start();

        expect(redis.connectCalls).toBe(0);
        expect(logger.info).toHaveBeenCalledWith(
            '[websocket:websocket-handler] redis connection established',
        );
    });

    test('connects when isOpen is not a boolean', async () => {
        redis.isOpen = undefined;
        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent });

        await subscriber.start();

        expect(redis.connectCalls).toBe(1);
    });

    test('skips connect when the client has no connect method', async () => {
        redis.connect = undefined;
        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent });

        await subscriber.start();

        expect(redis.subscribedChannels).toEqual([...WEBSOCKET_SUBSCRIBED_CHANNELS]);
    });

    test('does not start twice while already running', async () => {
        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent });
        await subscriber.start();
        await subscriber.start();

        expect(redis.connectCalls).toBe(1);
        expect(redis.subscribedChannels).toEqual([...WEBSOCKET_SUBSCRIBED_CHANNELS]);
    });

    test('retries Redis connection failures without exiting', async () => {
        redis.connect = jest.fn()
            .mockRejectedValueOnce(new Error('ECONNREFUSED'))
            .mockImplementation(async () => {
                redis.isOpen = true;
            });

        const subscriber = createWebsocketSubscriber({
            redis,
            logger,
            handleEvent,
            sleepFn,
        });

        await subscriber.start();

        expect(redis.connect).toHaveBeenCalledTimes(2);
        expect(sleepFn).toHaveBeenCalledWith(50);
        expect(logger.error).toHaveBeenCalledWith(
            '[redis] connection failed (attempt 1), retrying in 50ms:',
            'ECONNREFUSED',
        );
        expect(subscriber.running).toBe(true);
    });

    test('stops retrying when stop is requested during a Redis outage', async () => {
        redis.connect = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
        const subscriber = createWebsocketSubscriber({
            redis,
            logger,
            handleEvent,
            sleepFn: jest.fn(async () => {
                await subscriber.stop();
            }),
        });

        await expect(subscriber.start()).resolves.toBeUndefined();
        expect(subscriber.running).toBe(false);
        expect(redis.connect).toHaveBeenCalledTimes(1);
    });

    test('deserializes a TaskAssigned message and logs through the handler', async () => {
        const subscriber = createWebsocketSubscriber({ redis, logger });
        await subscriber.start();

        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, validMessage);

        expect(logger.info).toHaveBeenCalledWith(
            '[websocket:websocket-handler] ingested event=TaskAssigned taskId=task-1 correlationId=corr-1',
        );
    });

    test('keeps processing after a malformed event (per-event try/catch)', async () => {
        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent });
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
            .mockRejectedValueOnce(new Error('broadcast down'))
            .mockResolvedValueOnce({ handled: true });

        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent });
        await subscriber.start();

        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, validMessage);
        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, JSON.stringify({
            type: 'TaskAssigned',
            taskId: 'task-2',
            correlationId: 'corr-2',
        }));

        expect(handleEvent).toHaveBeenCalledTimes(2);
        expect(logger.error).toHaveBeenCalledWith(
            '[websocket:websocket-handler] failed to process event on domain.events.TaskAssigned:',
            'broadcast down',
        );
        expect(handleEvent.mock.calls[1][0].taskId).toBe('task-2');
    });

    test('unsubscribes and quits redis on stop', async () => {
        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent });
        await subscriber.start();
        await subscriber.stop();

        expect(redis.unsubscribeCalls).toBe(1);
        expect(redis.quitCalls).toBe(1);
        expect(subscriber.running).toBe(false);
    });

    test('falls back to disconnect when quit is unavailable', async () => {
        redis.quit = undefined;
        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent });
        await subscriber.start();
        await subscriber.stop();

        expect(redis.disconnectCalls).toBe(1);
    });

    test('stop still succeeds when redis has no unsubscribe/quit/disconnect', async () => {
        redis.unsubscribe = undefined;
        redis.quit = undefined;
        redis.disconnect = undefined;
        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent });
        await subscriber.start();

        await expect(subscriber.stop()).resolves.toBeUndefined();
        expect(subscriber.running).toBe(false);
    });

    test('logs a non-Error rejection without stalling later events', async () => {
        handleEvent.mockRejectedValueOnce('boom').mockResolvedValueOnce({ handled: true });
        const subscriber = createWebsocketSubscriber({ redis, logger, handleEvent });
        await subscriber.start();

        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, validMessage);
        await redis.emit(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED, validMessage);

        expect(handleEvent).toHaveBeenCalledTimes(2);
        expect(logger.error).toHaveBeenCalledWith(
            '[websocket:websocket-handler] failed to process event on domain.events.TaskAssigned:',
            'boom',
        );
    });

    test('processIncomingMessage swallows deserialization errors and returns null', async () => {
        const result = await processIncomingMessage('not-json', 'unknown-channel', { logger });

        expect(result).toBeNull();
        expect(logger.error).toHaveBeenCalled();
    });

    test('does not import the HTTP app or the notifier module', () => {
        jest.resetModules();
        const path = require('node:path');
        const backendRoot = path.resolve(__dirname, '../..');
        const before = new Set(Object.keys(require.cache));
        require('../../websocket/subscriber');
        const loaded = Object.keys(require.cache).filter((file) => !before.has(file));

        expect(loaded).not.toContain(path.join(backendRoot, 'app.js'));
        expect(loaded).not.toContain(path.join(backendRoot, 'index.js'));
        expect(loaded.some((file) => (
            file.includes(`${path.sep}notifier${path.sep}`)
            || file.endsWith(`${path.sep}notifier.js`)
        ))).toBe(false);
    });

    test('retries when subscribe fails because Redis restarted', async () => {
        redis.subscribe = jest.fn()
            .mockRejectedValueOnce(new Error('connection closed'))
            .mockImplementation(async (channels, listener) => {
                const list = Array.isArray(channels) ? channels : [channels];
                redis.subscribedChannels.push(...list);
                redis.listeners.push(listener);
            });

        const subscriber = createWebsocketSubscriber({
            redis,
            logger,
            handleEvent,
            sleepFn,
        });

        await subscriber.start();

        expect(redis.subscribe).toHaveBeenCalledTimes(2);
        expect(subscriber.running).toBe(true);
    });

    test('returns quietly when stop() races with an unexpected start error', async () => {
        let subscriber;
        const connectRetry = jest.fn(async () => {
            await subscriber.stop();
            throw new Error('socket closed');
        });

        subscriber = createWebsocketSubscriber({
            redis,
            logger,
            handleEvent,
            connectRetry,
        });

        await expect(subscriber.start()).resolves.toBeUndefined();
        expect(subscriber.running).toBe(false);
    });

    test('rethrows unexpected start errors while still running', async () => {
        const connectRetry = jest.fn().mockRejectedValue(new Error('boom'));
        const subscriber = createWebsocketSubscriber({
            redis,
            logger,
            handleEvent,
            connectRetry,
        });

        await expect(subscriber.start()).rejects.toThrow('boom');
    });
});
