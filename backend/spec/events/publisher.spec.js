jest.mock('../../logger', () => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
}));
jest.mock('../../redis/client', () => ({
    createRedisClient: jest.fn(),
}));

const logger = require('../../logger');
const { createRedisClient } = require('../../redis/client');
const { MockRedisSubscriber } = require('../support/mockRedis');
const {
    publishDomainEvent,
    buildEnvelope,
    setPublisherClient,
    closePublisher,
} = require('../../events/publisher');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('events/publisher', () => {
    let client;

    beforeEach(() => {
        jest.clearAllMocks();
        client = new MockRedisSubscriber({ isOpen: true });
    });

    afterEach(async () => {
        await closePublisher();
    });

    describe('buildEnvelope', () => {
        test('builds the common envelope from data and context', () => {
            const envelope = buildEnvelope('TaskMoved', {
                projectId: 42,
                payload: { task: { id: 't1' } },
            }, {
                correlationId: 'corr-1',
                actorId: 7,
                socketId: '  sock-1  ',
            });

            expect(envelope).toEqual({
                type: 'TaskMoved',
                eventId: expect.stringMatching(UUID_PATTERN),
                correlationId: 'corr-1',
                projectId: '42',
                actorId: '7',
                socketId: 'sock-1',
                occurredAt: expect.any(String),
                payload: { task: { id: 't1' } },
            });
            expect(new Date(envelope.occurredAt).toISOString()).toBe(envelope.occurredAt);
        });

        test('defaults correlationId, nullable ids and payload', () => {
            const envelope = buildEnvelope('ColumnDeleted');

            expect(envelope.correlationId).toMatch(UUID_PATTERN);
            expect(envelope.projectId).toBeNull();
            expect(envelope.actorId).toBeNull();
            expect(envelope.socketId).toBeNull();
            expect(envelope.payload).toEqual({});
        });

        test('generates a distinct eventId per envelope', () => {
            const first = buildEnvelope('TaskCreated', { projectId: 'p1' });
            const second = buildEnvelope('TaskCreated', { projectId: 'p1' });

            expect(first.eventId).not.toBe(second.eventId);
        });

        test('adds top-level TaskAssigned fields', () => {
            const envelope = buildEnvelope('TaskAssigned', {
                projectId: 'p1',
                payload: { task: { id: 't1' } },
                taskId: 't1',
                assigneeId: 'u2',
                assignedBy: 'u1',
                previousAssigneeId: null,
            }, { actorId: 'u1' });

            expect(envelope).toMatchObject({
                type: 'TaskAssigned',
                projectId: 'p1',
                taskId: 't1',
                assigneeId: 'u2',
                assignedBy: 'u1',
                previousAssigneeId: null,
            });
        });

        test('drops extra fields for non TaskAssigned events', () => {
            const envelope = buildEnvelope('TaskCreated', {
                projectId: 'p1',
                payload: {},
                taskId: 't1',
            });

            expect(envelope).not.toHaveProperty('taskId');
        });
    });

    describe('publishDomainEvent', () => {
        test('is a no-op in the test environment without an injected client', async () => {
            await expect(publishDomainEvent('TaskCreated', { projectId: 'p1' })).resolves.toBeNull();
            expect(createRedisClient).not.toHaveBeenCalled();
        });

        test('publishes the JSON envelope on domain.events.<Type>', async () => {
            setPublisherClient(client);

            const envelope = await publishDomainEvent('TaskMoved', {
                projectId: 'p1',
                payload: { task: { id: 't1', column_id: 'c2' } },
            }, { correlationId: 'corr-1', actorId: 'u1', socketId: 's1' });

            expect(client.published).toHaveLength(1);
            expect(client.published[0].channel).toBe('domain.events.TaskMoved');
            expect(JSON.parse(client.published[0].message)).toEqual(envelope);
            expect(envelope).toMatchObject({
                type: 'TaskMoved',
                projectId: 'p1',
                actorId: 'u1',
                socketId: 's1',
                correlationId: 'corr-1',
            });
        });

        test('connects a closed injected client once before publishing', async () => {
            client.isOpen = false;
            setPublisherClient(client);

            await Promise.all([
                publishDomainEvent('TaskCreated', { projectId: 'p1' }),
                publishDomainEvent('TaskDeleted', { projectId: 'p1', payload: { taskId: 't1' } }),
            ]);

            expect(client.connectCalls).toBe(1);
            expect(client.published.map((entry) => entry.channel)).toEqual([
                'domain.events.TaskCreated',
                'domain.events.TaskDeleted',
            ]);
        });

        test('returns null and logs when Redis publish fails', async () => {
            client.publish = jest.fn().mockRejectedValue(new Error('redis down'));
            setPublisherClient(client);

            await expect(publishDomainEvent('TaskCreated', { projectId: 'p1' }, { correlationId: 'corr-9' }))
                .resolves.toBeNull();

            expect(logger.error).toHaveBeenCalledWith('Failed to publish domain event', expect.objectContaining({
                type: 'TaskCreated',
                correlationId: 'corr-9',
                projectId: 'p1',
                error: expect.any(Error),
            }));
        });

        test('returns null and logs when connect fails', async () => {
            client.isOpen = false;
            client.connect = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
            setPublisherClient(client);

            await expect(publishDomainEvent('TaskCreated', { projectId: 'p1' })).resolves.toBeNull();
            expect(logger.error).toHaveBeenCalledWith('Failed to publish domain event', expect.any(Object));
        });

        test('lazily creates the Redis client outside the test environment', async () => {
            const previousEnv = process.env.NODE_ENV;
            const lazyClient = new MockRedisSubscriber({ isOpen: false });
            createRedisClient.mockReturnValue(lazyClient);
            process.env.NODE_ENV = 'production';

            try {
                await publishDomainEvent('ColumnCreated', { projectId: 'p1', payload: { column: { id: 'c1' } } });
                await publishDomainEvent('ColumnDeleted', { projectId: 'p1', payload: { columnId: 'c1' } });
            } finally {
                process.env.NODE_ENV = previousEnv;
            }

            expect(createRedisClient).toHaveBeenCalledTimes(1);
            expect(lazyClient.connectCalls).toBe(1);
            expect(lazyClient.published).toHaveLength(2);
        });
    });

    describe('closePublisher', () => {
        test('quits an open client and disables publishing again', async () => {
            setPublisherClient(client);

            await closePublisher();

            expect(client.quitCalls).toBe(1);
            await expect(publishDomainEvent('TaskCreated', { projectId: 'p1' })).resolves.toBeNull();
            expect(client.published).toHaveLength(0);
        });

        test('falls back to disconnect when quit is unavailable', async () => {
            client.quit = undefined;
            setPublisherClient(client);

            await closePublisher();

            expect(client.disconnectCalls).toBe(1);
        });

        test('skips closed clients and resolves without a client', async () => {
            client.isOpen = false;
            setPublisherClient(client);

            await closePublisher();
            await expect(closePublisher()).resolves.toBeUndefined();

            expect(client.quitCalls).toBe(0);
        });

        test('logs but does not throw when quit fails', async () => {
            client.quit = jest.fn().mockRejectedValue(new Error('boom'));
            setPublisherClient(client);

            await expect(closePublisher()).resolves.toBeUndefined();
            expect(logger.error).toHaveBeenCalledWith('Failed to close event publisher', expect.any(Object));
        });
    });
});
