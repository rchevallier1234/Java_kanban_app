const { Buffer } = require('node:buffer');
const { EVENT_TYPES } = require('./types');
const { getEventTypeForChannel } = require('./channels');
const { extractOriginatorSocketId } = require('./socketId');

function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !Buffer.isBuffer(value);
}

function requireNonEmptyString(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
        const error = new Error(`${field} is required`);
        error.code = 'INVALID_EVENT_FIELD';
        error.field = field;
        throw error;
    }

    return value.trim();
}

function optionalString(value) {
    if (value == null) {
        return null;
    }

    return String(value);
}

function parsePayload(payload) {
    if (payload == null) {
        const error = new Error('Event payload is empty');
        error.code = 'EMPTY_PAYLOAD';
        throw error;
    }

    if (isPlainObject(payload)) {
        return payload;
    }

    const raw = Buffer.isBuffer(payload) ? payload.toString('utf8') : String(payload);
    if (raw.trim() === '') {
        const error = new Error('Event payload is empty');
        error.code = 'EMPTY_PAYLOAD';
        throw error;
    }

    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch (error) {
        const wrapped = new Error('Event payload is not valid JSON');
        wrapped.code = 'INVALID_JSON';
        wrapped.cause = error;
        throw wrapped;
    }

    if (!isPlainObject(parsed)) {
        const error = new Error('Event payload must be a JSON object');
        error.code = 'INVALID_PAYLOAD';
        throw error;
    }

    return parsed;
}

function resolveEventType(data, channel) {
    const channelType = getEventTypeForChannel(channel);
    const payloadType = typeof data.type === 'string' && data.type.trim() !== ''
        ? data.type.trim()
        : null;

    if (!payloadType && !channelType) {
        const error = new Error('Event type is required');
        error.code = 'MISSING_EVENT_TYPE';
        throw error;
    }

    if (payloadType && channelType && payloadType !== channelType) {
        const error = new Error(
            `Event type mismatch: payload=${payloadType} channel=${channelType}`,
        );
        error.code = 'EVENT_TYPE_MISMATCH';
        throw error;
    }

    return payloadType || channelType;
}

function extractEventMeta(data) {
    if (isPlainObject(data.meta)) {
        return { ...data.meta };
    }

    if (isPlainObject(data.metadata)) {
        return { ...data.metadata };
    }

    return null;
}

function invalidField(field, message = `${field} is required`) {
    const error = new Error(message);
    error.code = 'INVALID_EVENT_FIELD';
    error.field = field;
    return error;
}

function requireIdentifier(value, field) {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return String(value);
    }

    return requireNonEmptyString(value, field);
}

function requireObject(value, field) {
    if (!isPlainObject(value)) {
        throw invalidField(field, `${field} must be an object`);
    }

    return value;
}

function requireArray(value, field) {
    if (!Array.isArray(value)) {
        throw invalidField(field, `${field} must be an array`);
    }

    return value;
}

function deserializeTaskAssigned(data) {
    return {
        type: EVENT_TYPES.TASK_ASSIGNED,
        eventId: optionalString(data.eventId),
        taskId: requireNonEmptyString(data.taskId, 'taskId'),
        correlationId: requireNonEmptyString(data.correlationId, 'correlationId'),
        assigneeId: optionalString(data.assigneeId),
        assignedBy: optionalString(data.assignedBy),
        previousAssigneeId: optionalString(data.previousAssigneeId),
        projectId: optionalString(data.projectId),
        actorId: optionalString(data.actorId),
        occurredAt: optionalString(data.occurredAt),
        socketId: extractOriginatorSocketId(data),
        payload: isPlainObject(data.payload) ? { ...data.payload } : {},
        meta: extractEventMeta(data),
    };
}

function requireTaskPayload(payload) {
    const task = requireObject(payload.task, 'payload.task');
    requireIdentifier(task.id, 'payload.task.id');
}

function requireColumnPayload(payload) {
    const column = requireObject(payload.column, 'payload.column');
    requireIdentifier(column.id, 'payload.column.id');
}

const BOARD_PAYLOAD_VALIDATORS = Object.freeze({
    [EVENT_TYPES.TASK_CREATED]: requireTaskPayload,
    [EVENT_TYPES.TASK_UPDATED]: requireTaskPayload,
    [EVENT_TYPES.TASK_MOVED]: requireTaskPayload,
    [EVENT_TYPES.TASK_DELETED]: (payload) => requireIdentifier(payload.taskId, 'payload.taskId'),
    [EVENT_TYPES.COLUMN_CREATED]: requireColumnPayload,
    [EVENT_TYPES.COLUMN_RENAMED]: requireColumnPayload,
    [EVENT_TYPES.COLUMNS_REORDERED]: (payload) => requireArray(payload.columns, 'payload.columns'),
    [EVENT_TYPES.COLUMN_DELETED]: (payload) => requireIdentifier(payload.columnId, 'payload.columnId'),
    [EVENT_TYPES.MEMBER_JOINED]: (payload) => requireObject(payload.member, 'payload.member'),
    [EVENT_TYPES.MEMBER_REMOVED]: (payload) => requireIdentifier(payload.userId, 'payload.userId'),
});

function deserializeBoardEvent(data, type) {
    const validatePayload = BOARD_PAYLOAD_VALIDATORS[type];
    if (!validatePayload) {
        const error = new Error(`Unknown domain event type: ${type}`);
        error.code = 'UNKNOWN_EVENT_TYPE';
        throw error;
    }

    const payload = requireObject(data.payload, 'payload');
    validatePayload(payload);

    return {
        type,
        eventId: optionalString(data.eventId),
        correlationId: requireNonEmptyString(data.correlationId, 'correlationId'),
        projectId: requireIdentifier(data.projectId, 'projectId'),
        actorId: optionalString(data.actorId),
        socketId: extractOriginatorSocketId(data),
        occurredAt: optionalString(data.occurredAt),
        payload: { ...payload },
    };
}

function deserializeDomainEvent(payload, channel) {
    const data = parsePayload(payload);
    const type = resolveEventType(data, channel);

    if (type === EVENT_TYPES.TASK_ASSIGNED) {
        return deserializeTaskAssigned(data);
    }

    return deserializeBoardEvent(data, type);
}

module.exports = {
    deserializeDomainEvent,
    parsePayload,
    resolveEventType,
    deserializeTaskAssigned,
    deserializeBoardEvent,
    extractEventMeta,
};
