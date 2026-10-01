const { handleWebsocketEvent, getBoardId, toWebsocketFrame } = require('../../websocket/handler');
const { CONSUMER_GROUPS } = require('../../events/channels');
const { createBoardRooms, WEBSOCKET_OPEN } = require('../../websocket/rooms');

function assignedEvent(overrides = {}) {
    return {
        type: 'TaskAssigned',
        taskId: 'task-1',
        correlationId: 'corr-1',
        projectId: 'board-1',
        ...overrides,
    };
}

function openSocket(id, overrides = {}) {
    return {
        id,
        send: jest.fn(),
        readyState: WEBSOCKET_OPEN,
        ...overrides,
    };
}

describe('handleWebsocketEvent', () => {
    let logger;
    let rooms;
    let originator;
    let peer;

    beforeEach(() => {
        logger = {
            info: jest.fn(),
            error: jest.fn(),
        };
        rooms = createBoardRooms();
        originator = openSocket('sock-a');
        peer = openSocket('sock-b');
        rooms.join('board-1', originator);
        rooms.join('board-1', peer);
    });

    test('logs the ingested event type, taskId and correlation id', () => {
        const result = handleWebsocketEvent(assignedEvent(), { logger });

        expect(logger.info).toHaveBeenCalledWith(
            '[websocket:websocket-handler] ingested event=TaskAssigned taskId=task-1 correlationId=corr-1',
        );
        expect(result).toMatchObject({
            handled: true,
            consumerGroup: CONSUMER_GROUPS.WEBSOCKET_HANDLER,
            type: 'TaskAssigned',
            taskId: 'task-1',
            correlationId: 'corr-1',
            originatorSocketId: null,
            fallback: true,
            recipients: [],
        });
    });

    test('uses the provided consumer group in the log line', () => {
        handleWebsocketEvent(
            assignedEvent({ taskId: 'task-2', correlationId: 'corr-2' }),
            { logger, consumerGroup: 'websocket-worker-a' },
        );

        expect(logger.info).toHaveBeenCalledWith(
            '[websocket:websocket-worker-a] ingested event=TaskAssigned taskId=task-2 correlationId=corr-2',
        );
    });

    test('rejects a missing event', () => {
        expect(() => handleWebsocketEvent(null, { logger })).toThrow('Event is required');
        expect(() => handleWebsocketEvent(undefined, { logger })).toThrow('Event is required');
        expect(() => handleWebsocketEvent('nope', { logger })).toThrow('Event is required');
    });

    test('rejects an event without a type', () => {
        expect(() => handleWebsocketEvent({ taskId: 'task-1' }, { logger }))
            .toThrow('Event type is required');
    });

    test('defaults to console.info when no logger is provided', () => {
        const spy = jest.spyOn(console, 'info').mockImplementation(() => {});

        try {
            handleWebsocketEvent(assignedEvent({
                taskId: 'task-9',
                correlationId: 'corr-9',
            }));
            expect(spy).toHaveBeenCalledWith(
                '[websocket:websocket-handler] ingested event=TaskAssigned taskId=task-9 correlationId=corr-9',
            );
        } finally {
            spy.mockRestore();
        }
    });

    test('extracts X-Socket-ID and skips that socket in the board room', () => {
        const result = handleWebsocketEvent(
            assignedEvent({
                meta: { 'X-Socket-ID': 'sock-a' },
            }),
            { logger, rooms },
        );

        expect(result.originatorSocketId).toBe('sock-a');
        expect(result.excludedSocketId).toBe('sock-a');
        expect(result.fallback).toBe(false);
        expect(result.recipients).toEqual(['sock-b']);
        expect(originator.send).not.toHaveBeenCalled();
        expect(peer.send).toHaveBeenCalledTimes(1);
        expect(JSON.parse(peer.send.mock.calls[0][0])).toMatchObject({
            type: 'TaskAssigned',
            correlationId: 'corr-1',
            projectId: 'board-1',
            payload: { taskId: 'task-1' },
        });
    });

    test('broadcasts generic board events with their payload', () => {
        const task = { id: 'task-7', column_id: 'col-2' };
        const result = handleWebsocketEvent({
            type: 'TaskMoved',
            eventId: 'evt-1',
            correlationId: 'corr-7',
            projectId: 'board-1',
            actorId: 'user-1',
            socketId: 'sock-a',
            occurredAt: '2026-09-30T00:00:00.000Z',
            payload: { task },
        }, { logger, rooms });

        expect(result.recipients).toEqual(['sock-b']);
        expect(result.evictedSocketIds).toEqual([]);
        expect(JSON.parse(peer.send.mock.calls[0][0])).toEqual({
            type: 'TaskMoved',
            projectId: 'board-1',
            payload: { task },
            actorId: 'user-1',
            correlationId: 'corr-7',
            occurredAt: '2026-09-30T00:00:00.000Z',
        });
    });

    describe('MemberRemoved', () => {
        function memberRemoved(overrides = {}) {
            return {
                type: 'MemberRemoved',
                correlationId: 'corr-m',
                projectId: 'board-1',
                actorId: 'owner-1',
                payload: { userId: 'user-2' },
                ...overrides,
            };
        }

        test('broadcasts to the whole room then evicts the removed user sockets', () => {
            const removedA = openSocket('sock-c', { userId: 'user-2' });
            const removedB = openSocket('sock-d', { userId: 'user-2' });
            originator.userId = 'owner-1';
            peer.userId = 'user-3';
            rooms.join('board-1', removedA);
            rooms.join('board-1', removedB);

            const result = handleWebsocketEvent(memberRemoved(), { logger, rooms });

            expect(result.recipients).toEqual(['sock-a', 'sock-b', 'sock-c', 'sock-d']);
            expect(result.evictedSocketIds).toEqual(['sock-c', 'sock-d']);
            expect(removedA.send).toHaveBeenCalledTimes(1);
            expect(JSON.parse(removedA.send.mock.calls[0][0])).toMatchObject({
                type: 'MemberRemoved',
                payload: { userId: 'user-2' },
            });
            expect(rooms.list('board-1')).toEqual([originator, peer]);
        });

        test('still notifies the removed user when they are the originator', () => {
            const removed = openSocket('sock-c', { userId: 'user-2' });
            rooms.join('board-1', removed);

            const result = handleWebsocketEvent(
                memberRemoved({ actorId: 'user-2', socketId: 'sock-c' }),
                { logger, rooms },
            );

            expect(result.recipients).toEqual(['sock-a', 'sock-b']);
            expect(result.evictedSocketIds).toEqual(['sock-c']);
            expect(removed.send).toHaveBeenCalledTimes(1);
            expect(rooms.get('board-1', 'sock-c')).toBeNull();
        });

        test('skips eviction when the payload has no userId', () => {
            const result = handleWebsocketEvent(memberRemoved({ payload: {} }), { logger, rooms });

            expect(result.evictedSocketIds).toEqual([]);
            expect(rooms.list('board-1')).toHaveLength(2);
        });

        test('logs eviction failures without throwing', () => {
            const failingRooms = {
                list: () => [],
                evictUser: () => {
                    throw new Error('evict down');
                },
            };

            expect(() => handleWebsocketEvent(memberRemoved(), { logger, rooms: failingRooms }))
                .not.toThrow();
            expect(logger.error).toHaveBeenCalledWith(
                '[websocket:websocket-handler] member eviction failed:',
                'evict down',
            );
        });

        test('logs a failed final frame to an evicted socket', () => {
            const removed = openSocket('sock-c', {
                userId: 'user-2',
                send: jest.fn(() => {
                    throw new Error('closed');
                }),
            });
            rooms.join('board-1', removed);

            handleWebsocketEvent(memberRemoved(), {
                logger,
                rooms,
                broadcast: () => ({ boardId: 'board-1', sentTo: [] }),
            });

            expect(logger.error).toHaveBeenCalledWith(
                '[websocket:websocket-handler] failed to notify evicted socket sock-c:',
                'closed',
            );
        });
    });

    test('falls back to a full room broadcast when X-Socket-ID is missing', () => {
        const result = handleWebsocketEvent(assignedEvent(), { logger, rooms });

        expect(result.originatorSocketId).toBeNull();
        expect(result.fallback).toBe(true);
        expect(originator.send).toHaveBeenCalledTimes(1);
        expect(peer.send).toHaveBeenCalledTimes(1);
    });

    test('falls back when X-Socket-ID refers to a disconnected client', () => {
        originator.readyState = 3;
        delete originator.connected;

        const result = handleWebsocketEvent(
            assignedEvent({ socketId: 'sock-a' }),
            { logger, rooms },
        );

        expect(result.fallback).toBe(true);
        expect(result.excludedSocketId).toBeNull();
        expect(originator.send).not.toHaveBeenCalled();
        expect(peer.send).toHaveBeenCalledTimes(1);
    });

    test('does not throw when the injected broadcaster fails', () => {
        const broadcast = jest.fn(() => {
            throw new Error('hub down');
        });

        expect(() => handleWebsocketEvent(
            assignedEvent({ socketId: 'sock-a' }),
            { logger, rooms, broadcast },
        )).not.toThrow();
        expect(logger.error).toHaveBeenCalledWith(
            '[websocket:websocket-handler] board broadcast failed:',
            'hub down',
        );
    });

    test('logs a non-Error broadcast failure', () => {
        const broadcast = jest.fn(() => {
            throw 'hub down';
        });

        handleWebsocketEvent(assignedEvent(), {
            logger: { info: jest.fn() },
            rooms,
            broadcast,
        });
    });

    test('uses a default delivery result when broadcast returns nothing', () => {
        const result = handleWebsocketEvent(assignedEvent(), {
            logger,
            rooms,
            broadcast: () => null,
        });

        expect(result.fallback).toBe(true);
        expect(result.recipients).toEqual([]);
    });

    test('uses boardId when projectId is absent', () => {
        const result = handleWebsocketEvent(
            assignedEvent({
                projectId: null,
                boardId: 'board-1',
                socketId: 'sock-a',
            }),
            { logger, rooms },
        );

        expect(result.boardId).toBe('board-1');
        expect(originator.send).not.toHaveBeenCalled();
        expect(peer.send).toHaveBeenCalledTimes(1);
    });

    test('skips broadcast when no room registry is provided even if a function exists', () => {
        const broadcast = jest.fn();
        const result = handleWebsocketEvent(assignedEvent({ socketId: 'sock-a' }), {
            logger,
            broadcast,
        });

        expect(broadcast).not.toHaveBeenCalled();
        expect(result.originatorSocketId).toBe('sock-a');
        expect(result.recipients).toEqual([]);
    });

    test('skips broadcast when the broadcast function is missing', () => {
        const result = handleWebsocketEvent(assignedEvent({ socketId: 'sock-a' }), {
            logger,
            rooms,
            broadcast: null,
        });

        expect(originator.send).not.toHaveBeenCalled();
        expect(result.originatorSocketId).toBe('sock-a');
        expect(result.recipients).toEqual([]);
    });

    test('normalizes a partial broadcast result', () => {
        const result = handleWebsocketEvent(assignedEvent(), {
            logger,
            rooms,
            broadcast: () => ({ fallback: 0, excludedSocketId: undefined }),
        });

        expect(result.fallback).toBe(false);
        expect(result.excludedSocketId).toBeNull();
        expect(result.recipients).toEqual([]);
        expect(result.boardId).toBe('board-1');
    });
});

describe('getBoardId and toWebsocketFrame', () => {
    test('prefers boardId then projectId and ignores blanks', () => {
        expect(getBoardId({ boardId: 'board-9', projectId: 'proj-1' })).toBe('board-9');
        expect(getBoardId({ projectId: 'proj-1' })).toBe('proj-1');
        expect(getBoardId({ projectId: '  ' })).toBeNull();
        expect(getBoardId({ boardId: '' })).toBeNull();
        expect(getBoardId({ projectId: null })).toBeNull();
        expect(getBoardId({})).toBeNull();
    });

    test('builds the generic frame without the originator socket id or event id', () => {
        expect(toWebsocketFrame({
            type: 'TaskCreated',
            eventId: 'evt-1',
            correlationId: 'corr-1',
            projectId: 'board-1',
            actorId: 'u1',
            socketId: 'sock-a',
            occurredAt: '2026-09-18T00:00:00.000Z',
            payload: { task: { id: 't1' } },
        })).toEqual({
            type: 'TaskCreated',
            projectId: 'board-1',
            payload: { task: { id: 't1' } },
            actorId: 'u1',
            correlationId: 'corr-1',
            occurredAt: '2026-09-18T00:00:00.000Z',
        });
    });

    test('derives a TaskAssigned payload when the event has none', () => {
        expect(toWebsocketFrame(assignedEvent({
            socketId: 'sock-a',
            assigneeId: 'u2',
            assignedBy: 'u1',
            previousAssigneeId: 'u0',
            occurredAt: '2026-09-18T00:00:00.000Z',
        }))).toEqual({
            type: 'TaskAssigned',
            projectId: 'board-1',
            payload: {
                taskId: 'task-1',
                assigneeId: 'u2',
                assignedBy: 'u1',
                previousAssigneeId: 'u0',
            },
            actorId: null,
            correlationId: 'corr-1',
            occurredAt: '2026-09-18T00:00:00.000Z',
        });
    });

    test('nulls optional frame fields when they are absent', () => {
        expect(toWebsocketFrame({ type: 'TaskAssigned', taskId: 't' })).toEqual({
            type: 'TaskAssigned',
            projectId: null,
            payload: {
                taskId: 't',
                assigneeId: null,
                assignedBy: null,
                previousAssigneeId: null,
            },
            actorId: null,
            correlationId: null,
            occurredAt: null,
        });
        expect(toWebsocketFrame({ type: 'ColumnCreated', payload: [] }).payload).toEqual({});
    });
});
