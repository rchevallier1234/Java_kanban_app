const { CONSUMER_GROUPS } = require('../events/channels');
const { evaluateAlertEligibility } = require('./rules');

function handleNotifierEvent(event, {
    logger = console,
    consumerGroup = CONSUMER_GROUPS.NOTIFIER,
    inbox = null,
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
        `[notifier:${consumerGroup}] event=${event.type} taskId=${event.taskId} assigneeId=${event.assigneeId} assignedBy=${event.assignedBy} correlationId=${event.correlationId}`,
    );

    if (inbox) {
        Promise.resolve(inbox(event.assigneeId, {
            id: event.correlationId,
            type: event.type,
            taskId: event.taskId,
            taskTitle: event.payload?.task?.title ?? null,
            projectId: event.projectId,
            assignedBy: event.assignedBy,
            occurredAt: event.occurredAt,
        })).catch((error) => {
            logger.error(
                `[notifier:${consumerGroup}] failed to store notification for ${event.assigneeId}:`,
                error.message || error,
            );
        });
    }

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
