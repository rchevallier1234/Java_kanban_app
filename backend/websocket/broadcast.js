const { Buffer } = require('node:buffer');
const { normalizeSocketId } = require('./originator');
const { isSocketConnected } = require('./rooms');

function serializeFrame(payload) {
    if (typeof payload === 'string' || Buffer.isBuffer(payload)) {
        return payload;
    }

    return JSON.stringify(payload);
}

function resolveExcludeSocketId(sockets, excludeSocketId) {
    const normalized = normalizeSocketId(excludeSocketId);
    if (!normalized) {
        return null;
    }

    const originator = sockets.find((socket) => (
        socket
        && String(socket.id) === normalized
        && isSocketConnected(socket)
    ));

    return originator ? normalized : null;
}

function broadcastToBoardRoom({
    rooms,
    boardId,
    payload,
    excludeSocketId,
    logger = console,
} = {}) {
    const emptyResult = {
        boardId: boardId == null ? null : String(boardId),
        excludedSocketId: null,
        fallback: true,
        sentTo: [],
    };

    try {
        if (!rooms || typeof rooms.list !== 'function') {
            return emptyResult;
        }

        if (boardId == null || String(boardId).trim() === '') {
            return emptyResult;
        }

        const sockets = rooms.list(boardId) || [];
        const skipId = resolveExcludeSocketId(sockets, excludeSocketId);
        let frame;

        try {
            frame = serializeFrame(payload);
        } catch (error) {
            if (typeof logger.error === 'function') {
                logger.error(
                    `[websocket] failed to serialize board ${boardId} frame:`,
                    error.message || error,
                );
            }
            return {
                ...emptyResult,
                boardId: String(boardId),
            };
        }

        const sentTo = [];

        for (const socket of sockets) {
            if (!isSocketConnected(socket)) {
                continue;
            }

            if (skipId && String(socket.id) === skipId) {
                continue;
            }

            try {
                socket.send(frame);
                sentTo.push(String(socket.id));
            } catch (error) {
                if (typeof logger.error === 'function') {
                    logger.error(
                        `[websocket] failed to send frame to ${socket.id}:`,
                        error.message || error,
                    );
                }
            }
        }

        return {
            boardId: String(boardId),
            excludedSocketId: skipId,
            fallback: skipId == null,
            sentTo,
        };
    } catch (error) {
        if (typeof logger.error === 'function') {
            logger.error(
                '[websocket] board broadcast failed:',
                error.message || error,
            );
        }

        return emptyResult;
    }
}

module.exports = {
    broadcastToBoardRoom,
};
