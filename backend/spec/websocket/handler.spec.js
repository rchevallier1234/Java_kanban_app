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
            taskId: 'task-1',
            correlationId: 'corr-1',
            projectId: 'board-1',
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

    test('builds a frame without the originator socket id', () => {
        expect(toWebsocketFrame(assignedEvent({
            socketId: 'sock-a',
            assigneeId: 'u2',
            assignedBy: 'u1',
            previousAssigneeId: 'u0',
            occurredAt: '2026-09-18T00:00:00.000Z',
        }))).toEqual({
            type: 'TaskAssigned',
            taskId: 'task-1',
            correlationId: 'corr-1',
            projectId: 'board-1',
            assigneeId: 'u2',
            assignedBy: 'u1',
            previousAssigneeId: 'u0',
            occurredAt: '2026-09-18T00:00:00.000Z',
        });
    });

    test('nulls optional frame fields when they are absent', () => {
        expect(toWebsocketFrame({ type: 'TaskAssigned', taskId: 't', correlationId: 'c' })).toEqual({
            type: 'TaskAssigned',
            taskId: 't',
            correlationId: 'c',
            projectId: null,
            assigneeId: null,
            assignedBy: null,
            previousAssigneeId: null,
            occurredAt: null,
        });
    });
});
