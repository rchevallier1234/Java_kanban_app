const { broadcastToBoardRoom } = require('../../websocket/broadcast');
const { createBoardRooms, WEBSOCKET_OPEN } = require('../../websocket/rooms');

function openSocket(id, overrides = {}) {
    return {
        id,
        send: jest.fn(),
        readyState: WEBSOCKET_OPEN,
        ...overrides,
    };
}

describe('broadcastToBoardRoom', () => {
    let rooms;
    let logger;
    let originator;
    let peer;
    let extra;

    beforeEach(() => {
        rooms = createBoardRooms();
        logger = { error: jest.fn(), info: jest.fn() };
        originator = openSocket('sock-a');
        peer = openSocket('sock-b');
        extra = openSocket('sock-c');
        rooms.join('board-1', originator);
        rooms.join('board-1', peer);
        rooms.join('board-1', extra);
    });

    test('skips the originator socket and delivers to the rest of the room', () => {
        const result = broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload: { type: 'TaskAssigned', taskId: 'task-1' },
            excludeSocketId: 'sock-a',
            logger,
        });

        expect(originator.send).not.toHaveBeenCalled();
        expect(peer.send).toHaveBeenCalledTimes(1);
        expect(extra.send).toHaveBeenCalledTimes(1);
        expect(JSON.parse(peer.send.mock.calls[0][0])).toEqual({
            type: 'TaskAssigned',
            taskId: 'task-1',
        });
        expect(result).toEqual({
            boardId: 'board-1',
            excludedSocketId: 'sock-a',
            fallback: false,
            sentTo: ['sock-b', 'sock-c'],
        });
    });

    test('falls back to a full room broadcast when X-Socket-ID is omitted', () => {
        const result = broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload: { type: 'TaskMoved' },
            logger,
        });

        expect(originator.send).toHaveBeenCalledTimes(1);
        expect(peer.send).toHaveBeenCalledTimes(1);
        expect(extra.send).toHaveBeenCalledTimes(1);
        expect(result.fallback).toBe(true);
        expect(result.excludedSocketId).toBeNull();
        expect(result.sentTo).toEqual(['sock-a', 'sock-b', 'sock-c']);
    });

    test('falls back to a full room broadcast when X-Socket-ID is null or invalid', () => {
        expect(() => broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload: { type: 'TaskMoved' },
            excludeSocketId: null,
            logger,
        })).not.toThrow();

        expect(() => broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload: { type: 'TaskMoved' },
            excludeSocketId: '  ',
            logger,
        })).not.toThrow();

        expect(originator.send).toHaveBeenCalled();
        expect(peer.send).toHaveBeenCalled();
    });

    test('falls back to a full room broadcast when the originator already disconnected', () => {
        originator.readyState = 3;
        delete originator.connected;

        const result = broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload: { type: 'TaskAssigned' },
            excludeSocketId: 'sock-a',
            logger,
        });

        expect(originator.send).not.toHaveBeenCalled();
        expect(peer.send).toHaveBeenCalledTimes(1);
        expect(extra.send).toHaveBeenCalledTimes(1);
        expect(result.fallback).toBe(true);
        expect(result.excludedSocketId).toBeNull();
        expect(result.sentTo).toEqual(['sock-b', 'sock-c']);
    });

    test('skips other disconnected sockets without raising', () => {
        extra.connected = false;

        const result = broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload: 'already-serialized',
            excludeSocketId: 'sock-a',
            logger,
        });

        expect(extra.send).not.toHaveBeenCalled();
        expect(peer.send).toHaveBeenCalledWith('already-serialized');
        expect(result.sentTo).toEqual(['sock-b']);
    });

    test('logs send failures and continues delivering to the remaining sockets', () => {
        peer.send.mockImplementation(() => {
            throw new Error('broken pipe');
        });

        const result = broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload: { type: 'TaskAssigned' },
            excludeSocketId: 'sock-a',
            logger,
        });

        expect(logger.error).toHaveBeenCalledWith(
            '[websocket] failed to send frame to sock-b:',
            'broken pipe',
        );
        expect(extra.send).toHaveBeenCalledTimes(1);
        expect(result.sentTo).toEqual(['sock-c']);
    });

    test('falls back when the originator socket is no longer in the room', () => {
        const result = broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload: { type: 'TaskAssigned' },
            excludeSocketId: 'sock-gone',
            logger,
        });

        expect(result.fallback).toBe(true);
        expect(result.excludedSocketId).toBeNull();
        expect(originator.send).toHaveBeenCalledTimes(1);
        expect(peer.send).toHaveBeenCalledTimes(1);
        expect(extra.send).toHaveBeenCalledTimes(1);
    });

    test('treats a null room listing as empty', () => {
        const result = broadcastToBoardRoom({
            rooms: { list: () => null },
            boardId: 'board-1',
            payload: { type: 'TaskAssigned' },
            logger,
        });

        expect(result.sentTo).toEqual([]);
        expect(result.fallback).toBe(true);
    });

    test('returns an empty fallback result for missing rooms or board ids', () => {
        expect(broadcastToBoardRoom({ payload: {}, logger })).toEqual({
            boardId: null,
            excludedSocketId: null,
            fallback: true,
            sentTo: [],
        });
        expect(broadcastToBoardRoom({
            rooms: {},
            boardId: 'board-1',
            payload: {},
            logger,
        }).sentTo).toEqual([]);
        expect(broadcastToBoardRoom({
            rooms,
            boardId: '  ',
            payload: {},
            logger,
        }).fallback).toBe(true);
        expect(broadcastToBoardRoom({
            rooms,
            boardId: 'unknown-board',
            payload: {},
            logger,
        }).sentTo).toEqual([]);
    });

    test('does not throw when the frame cannot be serialized', () => {
        const circular = {};
        circular.self = circular;

        const result = broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload: circular,
            logger,
        });

        expect(result.fallback).toBe(true);
        expect(result.sentTo).toEqual([]);
        expect(logger.error).toHaveBeenCalled();
        expect(originator.send).not.toHaveBeenCalled();
    });

    test('sends Buffer frames as-is', () => {
        const frame = Buffer.from('frame');
        broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload: frame,
            excludeSocketId: 'sock-a',
            logger,
        });

        expect(peer.send).toHaveBeenCalledWith(frame);
    });

    test('logs a non-Error send failure', () => {
        peer.send.mockImplementation(() => {
            throw 'nope';
        });

        broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload: { type: 'TaskAssigned' },
            excludeSocketId: 'sock-a',
            logger: {},
        });

        expect(extra.send).toHaveBeenCalledTimes(1);
    });

    test('swallows unexpected room errors without raising', () => {
        const brokenRooms = {
            list() {
                throw new Error('room map exploded');
            },
        };

        expect(() => broadcastToBoardRoom({
            rooms: brokenRooms,
            boardId: 'board-1',
            payload: { type: 'TaskAssigned' },
            logger,
        })).not.toThrow();
        expect(logger.error).toHaveBeenCalledWith(
            '[websocket] board broadcast failed:',
            'room map exploded',
        );
    });

    test('swallows non-Error room failures without a logger.error method', () => {
        expect(() => broadcastToBoardRoom({
            rooms: {
                list() {
                    throw 'exploded';
                },
            },
            boardId: 'board-1',
            payload: { type: 'TaskAssigned' },
            logger: {},
        })).not.toThrow();
    });

    test('logs a non-Error serialize failure', () => {
        const payload = {
            toJSON() {
                throw 'bad-json';
            },
        };

        broadcastToBoardRoom({
            rooms,
            boardId: 'board-1',
            payload,
            logger: {},
        });

        expect(originator.send).not.toHaveBeenCalled();
    });
});
