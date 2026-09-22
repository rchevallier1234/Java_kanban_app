const { CONSUMER_GROUPS } = require('../events/channels');
const { extractOriginatorSocketId } = require('./originator');
const { broadcastToBoardRoom } = require('./broadcast');

function getBoardId(event) {
    const value = event.boardId ?? event.projectId;
    if (value == null) {
        return null;
    }

    const boardId = String(value).trim();
    return boardId === '' ? null : boardId;
}

function toWebsocketFrame(event) {
    return {
        type: event.type,
        taskId: event.taskId,
        correlationId: event.correlationId,
        projectId: event.projectId ?? null,
        assigneeId: event.assigneeId ?? null,
        assignedBy: event.assignedBy ?? null,
        previousAssigneeId: event.previousAssigneeId ?? null,
        occurredAt: event.occurredAt ?? null,
    };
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

    if (rooms && typeof broadcast === 'function') {
        try {
            delivery = broadcast({
                rooms,
                boardId,
                payload: toWebsocketFrame(event),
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
    };
}

module.exports = {
    handleWebsocketEvent,
    getBoardId,
    toWebsocketFrame,
};
