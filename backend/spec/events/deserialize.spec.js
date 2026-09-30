const { EVENT_TYPES } = require('../../events/types');
const {
    DOMAIN_EVENT_CHANNELS,
    NOTIFIER_SUBSCRIBED_CHANNELS,
    WEBSOCKET_SUBSCRIBED_CHANNELS,
    CONSUMER_GROUPS,
    getEventTypeForChannel,
} = require('../../events/channels');
const {
    deserializeDomainEvent,
    parsePayload,
    resolveEventType,
    extractEventMeta,
} = require('../../events/deserialize');

describe('domain event channels', () => {
    test('exposes TaskAssigned as the first subscribed notifier channel', () => {
        expect(NOTIFIER_SUBSCRIBED_CHANNELS).toEqual([
            DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
        ]);
    });

    test('keeps later domain channels defined but unsubscribed', () => {
        expect(DOMAIN_EVENT_CHANNELS.TASK_MOVED).toBe('domain.events.TaskMoved');
        expect(NOTIFIER_SUBSCRIBED_CHANNELS).not.toContain(DOMAIN_EVENT_CHANNELS.TASK_MOVED);
        expect(NOTIFIER_SUBSCRIBED_CHANNELS).not.toContain(DOMAIN_EVENT_CHANNELS.TASK_CREATED);
    });

    test('uses a notifier consumer group distinct from the websocket handler', () => {
        expect(CONSUMER_GROUPS.NOTIFIER).toBe('notifier');
        expect(CONSUMER_GROUPS.WEBSOCKET_HANDLER).toBe('websocket-handler');
        expect(CONSUMER_GROUPS.NOTIFIER).not.toBe(CONSUMER_GROUPS.WEBSOCKET_HANDLER);
    });

    test('subscribes the websocket-handler to every domain channel', () => {
        expect(WEBSOCKET_SUBSCRIBED_CHANNELS).toEqual([
            'domain.events.TaskAssigned',
            'domain.events.TaskCreated',
            'domain.events.TaskUpdated',
            'domain.events.TaskMoved',
            'domain.events.TaskDeleted',
            'domain.events.ColumnCreated',
            'domain.events.ColumnRenamed',
            'domain.events.ColumnsReordered',
            'domain.events.ColumnDeleted',
            'domain.events.MemberJoined',
            'domain.events.MemberRemoved',
        ]);
    });

    test('maps the TaskAssigned channel to its event type and unknown channels to null', () => {
        expect(getEventTypeForChannel(DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED)).toBe(
            EVENT_TYPES.TASK_ASSIGNED,
        );
        expect(getEventTypeForChannel('domain.events.Unknown')).toBeNull();
        expect(getEventTypeForChannel(undefined)).toBeNull();
    });
});

describe('deserializeDomainEvent', () => {
    const validPayload = {
        type: EVENT_TYPES.TASK_ASSIGNED,
        taskId: 'task-1',
        correlationId: 'corr-1',
        assigneeId: 'user-2',
        assignedBy: 'user-1',
        previousAssigneeId: 'user-3',
        projectId: 'proj-1',
        occurredAt: '2026-09-17T14:00:00.000Z',
    };

    test('deserializes a JSON TaskAssigned payload into a typed event', () => {
        const event = deserializeDomainEvent(JSON.stringify(validPayload));

        expect(event).toEqual({
            type: 'TaskAssigned',
            eventId: null,
            taskId: 'task-1',
            correlationId: 'corr-1',
            assigneeId: 'user-2',
            assignedBy: 'user-1',
            previousAssigneeId: 'user-3',
            projectId: 'proj-1',
            actorId: null,
            occurredAt: '2026-09-17T14:00:00.000Z',
            socketId: null,
            payload: {},
            meta: null,
        });
    });

    test('deserializes an already-parsed object payload', () => {
        const event = deserializeDomainEvent(validPayload);

        expect(event.type).toBe('TaskAssigned');
        expect(event.taskId).toBe('task-1');
    });

    test('deserializes a Buffer payload', () => {
        const event = deserializeDomainEvent(Buffer.from(JSON.stringify(validPayload)));

        expect(event.taskId).toBe('task-1');
        expect(event.correlationId).toBe('corr-1');
    });

    test('infers TaskAssigned from the channel when type is omitted', () => {
        const event = deserializeDomainEvent(
            { taskId: 'task-9', correlationId: 'corr-9' },
            DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
        );

        expect(event.type).toBe('TaskAssigned');
        expect(event.taskId).toBe('task-9');
    });

    test('treats a blank payload type as missing', () => {
        const event = deserializeDomainEvent(
            { type: '  ', taskId: 'task-8', correlationId: 'corr-8' },
            DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
        );

        expect(event.type).toBe('TaskAssigned');
        expect(() => deserializeDomainEvent({
            type: '',
            taskId: 'task-8',
            correlationId: 'corr-8',
        })).toThrow('Event type is required');
    });

    test('trims required string fields', () => {
        const event = deserializeDomainEvent({
            type: 'TaskAssigned',
            taskId: '  task-2  ',
            correlationId: '  corr-2  ',
        });

        expect(event.taskId).toBe('task-2');
        expect(event.correlationId).toBe('corr-2');
    });

    test('coerces optional fields and keeps missing optionals as null', () => {
        const event = deserializeDomainEvent({
            type: 'TaskAssigned',
            taskId: 'task-3',
            correlationId: 'corr-3',
            assigneeId: 42,
        });

        expect(event.assigneeId).toBe('42');
        expect(event.assignedBy).toBeNull();
        expect(event.previousAssigneeId).toBeNull();
        expect(event.projectId).toBeNull();
        expect(event.occurredAt).toBeNull();
    });

    test('rejects an empty payload', () => {
        expect(() => deserializeDomainEvent(null)).toThrow('Event payload is empty');
        expect(() => deserializeDomainEvent('   ')).toThrow('Event payload is empty');
    });

    test('rejects invalid JSON', () => {
        expect(() => deserializeDomainEvent('{not-json')).toThrow('Event payload is not valid JSON');
    });

    test('rejects a JSON array or primitive payload', () => {
        expect(() => deserializeDomainEvent('[1, 2]')).toThrow('Event payload must be a JSON object');
        expect(() => deserializeDomainEvent('"hello"')).toThrow('Event payload must be a JSON object');
    });

    test('rejects a missing event type when the channel is unknown', () => {
        expect(() => deserializeDomainEvent({ taskId: 'task-1', correlationId: 'corr-1' }))
            .toThrow('Event type is required');
    });

    test('rejects a payload type that does not match the channel', () => {
        expect(() => deserializeDomainEvent(
            { type: 'TaskMoved', taskId: 'task-1', correlationId: 'corr-1' },
            DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
        )).toThrow('Event type mismatch');
    });

    test('rejects an unknown event type', () => {
        expect(() => deserializeDomainEvent({
            type: 'BoardExploded',
            taskId: 'task-1',
            correlationId: 'corr-1',
        })).toThrow('Unknown domain event type: BoardExploded');
    });

    test('rejects TaskAssigned without taskId', () => {
        expect(() => deserializeDomainEvent({
            type: 'TaskAssigned',
            correlationId: 'corr-1',
        })).toThrow('taskId is required');
    });

    test('rejects TaskAssigned without correlationId', () => {
        expect(() => deserializeDomainEvent({
            type: 'TaskAssigned',
            taskId: 'task-1',
        })).toThrow('correlationId is required');
    });

    test('rejects blank required fields', () => {
        expect(() => deserializeDomainEvent({
            type: 'TaskAssigned',
            taskId: '   ',
            correlationId: 'corr-1',
        })).toThrow('taskId is required');
    });

    test('parsePayload and resolveEventType expose the same validation branches', () => {
        expect(parsePayload({ type: 'TaskAssigned' }).type).toBe('TaskAssigned');
        expect(resolveEventType({ type: 'TaskAssigned' })).toBe('TaskAssigned');
        expect(() => parsePayload(undefined)).toThrow('Event payload is empty');
        expect(() => resolveEventType({}, null)).toThrow('Event type is required');
    });

    test('keeps X-Socket-ID from event metadata without requiring it', () => {
        const event = deserializeDomainEvent({
            type: 'TaskAssigned',
            taskId: 'task-4',
            correlationId: 'corr-4',
            meta: { 'X-Socket-ID': ' sock-keep ' },
        });

        expect(event.socketId).toBe('sock-keep');
        expect(event.meta).toEqual({ 'X-Socket-ID': ' sock-keep ' });
    });

    test('reads metadata when meta is absent and ignores invalid socket ids', () => {
        const event = deserializeDomainEvent({
            type: 'TaskAssigned',
            taskId: 'task-5',
            correlationId: 'corr-5',
            metadata: { socketId: 99 },
        });

        expect(event.socketId).toBeNull();
        expect(event.meta).toEqual({ socketId: 99 });
    });
});

describe('extractEventMeta', () => {
    test('copies meta, then metadata, otherwise null', () => {
        expect(extractEventMeta({ meta: { a: 1 } })).toEqual({ a: 1 });
        expect(extractEventMeta({ meta: { a: 1 }, metadata: { b: 2 } })).toEqual({ a: 1 });
        expect(extractEventMeta({ metadata: { b: 2 } })).toEqual({ b: 2 });
        expect(extractEventMeta({ meta: ['nope'], metadata: { c: 3 } })).toEqual({ c: 3 });
        expect(extractEventMeta({})).toBeNull();
    });
});
