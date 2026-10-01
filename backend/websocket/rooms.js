const WEBSOCKET_OPEN = 1;

function isSocketConnected(socket) {
    if (!socket || typeof socket !== 'object') {
        return false;
    }

    if (typeof socket.send !== 'function') {
        return false;
    }

    if (typeof socket.connected === 'boolean') {
        return socket.connected;
    }

    if (typeof socket.readyState === 'number') {
        return socket.readyState === WEBSOCKET_OPEN;
    }

    return true;
}

function createBoardRooms() {
    const rooms = new Map();

    function join(boardId, socket) {
        if (boardId == null || String(boardId).trim() === '') {
            return false;
        }

        if (!socket || typeof socket !== 'object' || socket.id == null || String(socket.id).trim() === '') {
            return false;
        }

        const roomKey = String(boardId);
        let room = rooms.get(roomKey);
        if (!room) {
            room = new Map();
            rooms.set(roomKey, room);
        }

        room.set(String(socket.id), socket);
        return true;
    }

    function leave(boardId, socketId) {
        if (boardId == null || socketId == null) {
            return false;
        }

        const room = rooms.get(String(boardId));
        if (!room) {
            return false;
        }

        const deleted = room.delete(String(socketId));
        if (room.size === 0) {
            rooms.delete(String(boardId));
        }

        return deleted;
    }

    function list(boardId) {
        if (boardId == null) {
            return [];
        }

        const room = rooms.get(String(boardId));
        return room ? [...room.values()] : [];
    }

    function get(boardId, socketId) {
        if (boardId == null || socketId == null) {
            return null;
        }

        const room = rooms.get(String(boardId));
        if (!room) {
            return null;
        }

        return room.get(String(socketId)) || null;
    }

    function evictUser(boardId, userId) {
        if (boardId == null || userId == null) {
            return [];
        }

        const room = rooms.get(String(boardId));
        if (!room) {
            return [];
        }

        const evicted = [];
        for (const [socketId, socket] of room) {
            if (socket.userId != null && String(socket.userId) === String(userId)) {
                room.delete(socketId);
                evicted.push(socket);
            }
        }

        if (room.size === 0) {
            rooms.delete(String(boardId));
        }

        return evicted;
    }

    return {
        join,
        leave,
        list,
        get,
        evictUser,
    };
}

module.exports = {
    createBoardRooms,
    isSocketConnected,
    WEBSOCKET_OPEN,
};
