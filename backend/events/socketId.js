function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeSocketId(value) {
    if (typeof value !== 'string') {
        return null;
    }

    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
}

function readSocketIdFrom(source) {
    if (!isPlainObject(source)) {
        return undefined;
    }

    if (Object.prototype.hasOwnProperty.call(source, 'socketId')) {
        return source.socketId;
    }

    if (Object.prototype.hasOwnProperty.call(source, 'originatorSocketId')) {
        return source.originatorSocketId;
    }

    for (const [key, value] of Object.entries(source)) {
        if (key.toLowerCase() === 'x-socket-id') {
            return value;
        }
    }

    return undefined;
}

function extractOriginatorSocketId(event) {
    try {
        if (!isPlainObject(event)) {
            return null;
        }

        const candidates = [
            readSocketIdFrom(event),
            readSocketIdFrom(event.meta),
            readSocketIdFrom(event.metadata),
            readSocketIdFrom(event.headers),
        ];

        for (const candidate of candidates) {
            if (candidate === undefined) {
                continue;
            }

            const normalized = normalizeSocketId(candidate);
            if (normalized) {
                return normalized;
            }
        }

        return null;
    } catch {
        return null;
    }
}

module.exports = {
    extractOriginatorSocketId,
    normalizeSocketId,
};
