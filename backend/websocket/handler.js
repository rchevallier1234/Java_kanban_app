const { CONSUMER_GROUPS } = require('../events/channels');
const { extractOriginatorSocketId } = require('./originator');
const { broadcastToBoardRoom } = require('./broadcast');
const { isSocketConnected } = require('./rooms');

function getBoardId(event) {
    const value = event.boardId ?? event.projectId;
    if (value == null) {
        return null;
    }

    const boardId = String(value).trim();
    return boardId === '' ? null : boardId;
}

const MEMBER_REMOVED = 'MemberRemoved';

function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function getFramePayload(event) {
    if (isPlainObject(event.payload)) {
        return event.payload;
    }

    if (event.type === 'TaskAssigned') {
        return {
            taskId: event.taskId ?? null,
            assigneeId: event.assigneeId ?? null,
            assignedBy: event.assignedBy ?? null,
            previousAssigneeId: event.previousAssigneeId ?? null,
        };
    }

    return {};
}

function toWebsocketFrame(event) {
    return {
        type: event.type,
        projectId: getBoardId(event),
        payload: getFramePayload(event),
        actorId: event.actorId ?? null,
        correlationId: event.correlationId ?? null,
        occurredAt: event.occurredAt ?? null,
    };
}

function getRemovedUserId(event) {
    const value = isPlainObject(event.payload) ? event.payload.userId : undefined;
    if (value == null || String(value).trim() === '') {
        return null;
    }

    return String(value);
}

function evictRemovedMember(event, { rooms, boardId, frame, sentTo, logger, consumerGroup }) {
    const userId = getRemovedUserId(event);
    if (!userId || !boardId || typeof rooms.evictUser !== 'function') {
        return [];
    }

    const evicted = rooms.evictUser(boardId, userId) || [];
    const alreadyNotified = new Set(sentTo);
    const serialized = JSON.stringify(frame);

    for (const socket of evicted) {
        if (alreadyNotified.has(String(socket.id)) || !isSocketConnected(socket)) {
            continue;
        }

        try {
            socket.send(serialized);
        } catch (error) {
            if (typeof logger.error === 'function') {
                logger.error(
                    `[websocket:${consumerGroup}] failed to notify evicted socket ${socket.id}:`,
                    error.message || error,
                );
            }
        }
    }

    return evicted.map((socket) => String(socket.id));
}

function handleWebsocketEvent(event, {
    logger = console,
    consumerGroup = CONSUMER_GROUPS.WEBSOCKET_HANDLER,
    rooms = null,
    broadcast = broadcastToBoardRoom,
} = {}) {
    if (!event || typeof event !== 'object') {
        const error = new Error('Event is required');
        error.code = 'INVALID_EVENT';
        throw error;
    }

    if (!event.type) {
        const error = new Error('Event type is required');
        error.code = 'MISSING_EVENT_TYPE';
        throw error;
    }

    const originatorSocketId = extractOriginatorSocketId(event);
    const boardId = getBoardId(event);
    let delivery = {
        boardId,
        excludedSocketId: null,
        fallback: true,
        sentTo: [],
    };
    let evictedSocketIds = [];

    if (rooms && typeof broadcast === 'function') {
        const frame = toWebsocketFrame(event);

        try {
            delivery = broadcast({
                rooms,
                boardId,
                payload: frame,
                excludeSocketId: originatorSocketId,
                logger,
            }) || delivery;
        } catch (error) {
            if (typeof logger.error === 'function') {
                logger.error(
                    `[websocket:${consumerGroup}] board broadcast failed:`,
                    error.message || error,
                );
            }
        }

        if (event.type === MEMBER_REMOVED) {
            try {
                evictedSocketIds = evictRemovedMember(event, {
                    rooms,
                    boardId,
                    frame,
                    sentTo: Array.isArray(delivery.sentTo) ? delivery.sentTo : [],
                    logger,
                    consumerGroup,
                });
            } catch (error) {
                if (typeof logger.error === 'function') {
                    logger.error(
                        `[websocket:${consumerGroup}] member eviction failed:`,
                        error.message || error,
                    );
                }
            }
        }
    }

    logger.info(
        `[websocket:${consumerGroup}] ingested event=${event.type} taskId=${event.taskId} correlationId=${event.correlationId}`,
    );

    return {
        handled: true,
        consumerGroup,
        type: event.type,
        taskId: event.taskId,
        correlationId: event.correlationId,
        originatorSocketId,
        boardId: delivery.boardId ?? boardId,
        excludedSocketId: delivery.excludedSocketId ?? null,
        fallback: Boolean(delivery.fallback),
        recipients: Array.isArray(delivery.sentTo) ? delivery.sentTo : [],
        evictedSocketIds,
    };
}

module.exports = {
    handleWebsocketEvent,
    getBoardId,
    toWebsocketFrame,
};
