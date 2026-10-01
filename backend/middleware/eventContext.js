const { randomUUID } = require('node:crypto');
const { normalizeSocketId } = require('../events/socketId');

function readHeader(req, name) {
    if (typeof req.get === 'function') {
        return req.get(name);
    }

    return req.headers?.[name.toLowerCase()];
}

function buildEventContext(req) {
    const correlationId = typeof readHeader(req, 'X-Correlation-ID') === 'string'
        ? readHeader(req, 'X-Correlation-ID').trim()
        : '';

    return {
        socketId: normalizeSocketId(readHeader(req, 'X-Socket-ID')),
        correlationId: correlationId || randomUUID(),
        actorId: req.user?.id ?? null,
    };
}

function eventContext(req, res, next) {
    req.eventContext = buildEventContext(req);
    next();
}

function getEventContext(req) {
    const context = req.eventContext || buildEventContext(req);
    return {
        ...context,
        actorId: req.user?.id ?? context.actorId ?? null,
    };
}

module.exports = eventContext;
module.exports.eventContext = eventContext;
module.exports.buildEventContext = buildEventContext;
module.exports.getEventContext = getEventContext;
