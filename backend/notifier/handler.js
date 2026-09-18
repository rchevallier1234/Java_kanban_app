const { CONSUMER_GROUPS } = require('../events/channels');
const { evaluateAlertEligibility } = require('./rules');

function handleNotifierEvent(event, {
    logger = console,
    consumerGroup = CONSUMER_GROUPS.NOTIFIER,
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

    const decision = evaluateAlertEligibility(event);
    if (!decision.eligible) {
        return {
            handled: true,
            alerted: false,
            reason: decision.reason,
            consumerGroup,
            type: event.type,
            taskId: event.taskId,
            correlationId: event.correlationId,
        };
    }

    logger.info(
        `[notifier:${consumerGroup}] event=${event.type} taskId=${event.taskId} correlationId=${event.correlationId}`,
    );

    return {
        handled: true,
        alerted: true,
        reason: decision.reason,
        consumerGroup,
        type: event.type,
        taskId: event.taskId,
        correlationId: event.correlationId,
    };
}

module.exports = {
    handleNotifierEvent,
};
