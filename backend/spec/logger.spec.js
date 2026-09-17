const logger = require('../logger');

describe('logger', () => {
    let stdoutWrite;
    let chunks;

    beforeEach(() => {
        chunks = [];
        stdoutWrite = process.stdout.write;
        process.stdout.write = (chunk) => {
            chunks.push(String(chunk));
            return true;
        };
    });

    afterEach(() => {
        process.stdout.write = stdoutWrite;
    });

    test('emits structured JSON with trace_id and span_id fields', () => {
        logger.info('incoming request', { method: 'GET', path: '/items' });

        expect(chunks).toHaveLength(1);
        const entry = JSON.parse(chunks[0]);

        expect(entry).toMatchObject({
            level: 'info',
            message: 'incoming request',
            method: 'GET',
            path: '/items',
            trace_id: null,
            span_id: null,
        });
        expect(entry.timestamp).toEqual(expect.any(String));
    });
});
