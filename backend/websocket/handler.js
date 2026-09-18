const { CONSUMER_GROUPS } = require('../events/channels');

function handleWebsocketEvent(event, {
    logger = console,
    consumerGroup = CONSUMER_GROUPS.WEBSOCKET_HANDLER,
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

    logger.info(
        `[websocket:${consumerGroup}] ingested event=${event.type} taskId=${event.taskId} correlationId=${event.correlationId}`,
    );

    return {
        handled: true,
        consumerGroup,
        type: event.type,
        taskId: event.taskId,
        correlationId: event.correlationId,
    };
}

module.exports = {
    handleWebsocketEvent,
};
