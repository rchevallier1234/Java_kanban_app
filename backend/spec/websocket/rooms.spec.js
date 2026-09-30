const {
    createBoardRooms,
    isSocketConnected,
    WEBSOCKET_OPEN,
} = require('../../websocket/rooms');

function openSocket(id, overrides = {}) {
    return {
        id,
        send: jest.fn(),
        readyState: WEBSOCKET_OPEN,
        ...overrides,
    };
}

describe('isSocketConnected', () => {
    test('rejects missing sockets and sockets without send()', () => {
        expect(isSocketConnected(null)).toBe(false);
        expect(isSocketConnected({})).toBe(false);
        expect(isSocketConnected({ send: 'nope' })).toBe(false);
    });

    test('honours an explicit connected flag over readyState', () => {
        expect(isSocketConnected({ send: jest.fn(), connected: false, readyState: WEBSOCKET_OPEN })).toBe(false);
        expect(isSocketConnected({ send: jest.fn(), connected: true, readyState: 3 })).toBe(true);
    });

    test('uses readyState when connected is not a boolean', () => {
        expect(isSocketConnected({ send: jest.fn(), readyState: WEBSOCKET_OPEN })).toBe(true);
        expect(isSocketConnected({ send: jest.fn(), readyState: 3 })).toBe(false);
    });

    test('assumes connected when send() exists and no state is provided', () => {
        expect(isSocketConnected({ send: jest.fn() })).toBe(true);
    });
});

describe('createBoardRooms', () => {
    let rooms;

    beforeEach(() => {
        rooms = createBoardRooms();
    });

    test('joins sockets into a board room and lists them', () => {
        const socketA = openSocket('a');
        const socketB = openSocket('b');

        expect(rooms.join('board-1', socketA)).toBe(true);
        expect(rooms.join('board-1', socketB)).toBe(true);
        expect(rooms.list('board-1')).toEqual([socketA, socketB]);
        expect(rooms.get('board-1', 'a')).toBe(socketA);
    });

    test('ignores invalid join and leave arguments', () => {
        expect(rooms.join('', openSocket('a'))).toBe(false);
        expect(rooms.join(null, openSocket('a'))).toBe(false);
        expect(rooms.join('board-1', null)).toBe(false);
        expect(rooms.join('board-1', {})).toBe(false);
        expect(rooms.join('board-1', { id: '  ' })).toBe(false);
        expect(rooms.leave(null, 'a')).toBe(false);
        expect(rooms.leave('board-1', null)).toBe(false);
        expect(rooms.leave('missing', 'a')).toBe(false);
        expect(rooms.list(null)).toEqual([]);
        expect(rooms.list('missing')).toEqual([]);
        expect(rooms.get(null, 'a')).toBeNull();
        expect(rooms.get('board-1', null)).toBeNull();
        expect(rooms.get('missing', 'a')).toBeNull();
        expect(rooms.get('board-1', 'a')).toBeNull();
    });

    test('leaves one socket without dropping the room', () => {
        const socketA = openSocket('a');
        const socketB = openSocket('b');
        rooms.join('board-1', socketA);
        rooms.join('board-1', socketB);

        expect(rooms.leave('board-1', 'a')).toBe(true);
        expect(rooms.list('board-1')).toEqual([socketB]);
        expect(rooms.get('board-1', 'missing')).toBeNull();
    });

    test('leaves a socket and drops empty rooms', () => {
        rooms.join('board-1', openSocket('a'));
        expect(rooms.leave('board-1', 'a')).toBe(true);
        expect(rooms.list('board-1')).toEqual([]);
        expect(rooms.leave('board-1', 'a')).toBe(false);
    });

    test('evicts every socket of a user from one room only', () => {
        const mine1 = openSocket('a', { userId: 'u1' });
        const mine2 = openSocket('b', { userId: 'u1' });
        const other = openSocket('c', { userId: 'u2' });
        const anonymous = openSocket('d');
        const elsewhere = openSocket('e', { userId: 'u1' });
        rooms.join('board-1', mine1);
        rooms.join('board-1', mine2);
        rooms.join('board-1', other);
        rooms.join('board-1', anonymous);
        rooms.join('board-2', elsewhere);

        expect(rooms.evictUser('board-1', 'u1')).toEqual([mine1, mine2]);
        expect(rooms.list('board-1')).toEqual([other, anonymous]);
        expect(rooms.list('board-2')).toEqual([elsewhere]);
    });

    test('drops the room when eviction empties it', () => {
        rooms.join('board-1', openSocket('a', { userId: 7 }));

        expect(rooms.evictUser('board-1', '7')).toHaveLength(1);
        expect(rooms.list('board-1')).toEqual([]);
        expect(rooms.join('board-1', openSocket('b'))).toBe(true);
    });

    test('ignores invalid evictUser arguments', () => {
        expect(rooms.evictUser(null, 'u1')).toEqual([]);
        expect(rooms.evictUser('board-1', null)).toEqual([]);
        expect(rooms.evictUser('missing', 'u1')).toEqual([]);
    });
});
