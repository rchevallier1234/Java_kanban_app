'use strict';

const { trace } = require('@opentelemetry/api');

function getTraceContext() {
    const span = trace.getActiveSpan();
    if (!span) {
        return {
            trace_id: null,
            span_id: null,
        };
    }

    const { traceId, spanId } = span.spanContext();
    return {
        trace_id: traceId || null,
        span_id: spanId || null,
    };
}

function serializeError(error) {
    if (!error) {
        return undefined;
    }

    if (error instanceof Error) {
        return {
            name: error.name,
            message: error.message,
            stack: error.stack,
        };
    }

    return error;
}

function write(level, message, extra = {}) {
    const { error, ...fields } = extra;
    const entry = {
        timestamp: new Date().toISOString(),
        level,
        message,
        ...getTraceContext(),
        ...fields,
    };

    if (error !== undefined) {
        entry.error = serializeError(error);
    }

    const line = JSON.stringify(entry);
    if (level === 'error') {
        process.stderr.write(`${line}\n`);
        return;
    }

    process.stdout.write(`${line}\n`);
}

module.exports = {
    getTraceContext,
    info(message, extra) {
        write('info', message, extra);
    },
    warn(message, extra) {
        write('warn', message, extra);
    },
    error(message, extra) {
        write('error', message, extra);
    },
};
