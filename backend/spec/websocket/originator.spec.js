const {
    extractOriginatorSocketId,
    normalizeSocketId,
} = require('../../websocket/originator');

describe('extractOriginatorSocketId', () => {
    test('reads socketId from the event', () => {
        expect(extractOriginatorSocketId({ socketId: ' sock-a ' })).toBe('sock-a');
    });

    test('reads X-Socket-ID from parsed event metadata', () => {
        expect(extractOriginatorSocketId({
            meta: { 'X-Socket-ID': 'sock-meta' },
        })).toBe('sock-meta');
    });

    test('reads originatorSocketId and lowercase x-socket-id headers', () => {
        expect(extractOriginatorSocketId({
            originatorSocketId: 'sock-origin',
        })).toBe('sock-origin');
        expect(extractOriginatorSocketId({
            headers: { 'x-socket-id': 'sock-header' },
        })).toBe('sock-header');
        expect(extractOriginatorSocketId({
            metadata: { socketId: 'sock-metadata' },
        })).toBe('sock-metadata');
        expect(extractOriginatorSocketId({
            'X-Socket-ID': 'sock-header-field',
        })).toBe('sock-header-field');
    });

    test('prefers the event-level socketId over metadata', () => {
        expect(extractOriginatorSocketId({
            socketId: 'sock-event',
            meta: { 'X-Socket-ID': 'sock-meta' },
        })).toBe('sock-event');
    });

    test('falls back through invalid values until a usable id is found', () => {
        expect(extractOriginatorSocketId({
            socketId: '  ',
            meta: { 'X-Socket-ID': 'sock-fallback' },
        })).toBe('sock-fallback');
    });

    test('returns null for omitted, null, or invalid identifiers without throwing', () => {
        expect(extractOriginatorSocketId(undefined)).toBeNull();
        expect(extractOriginatorSocketId(null)).toBeNull();
        expect(extractOriginatorSocketId('sock-a')).toBeNull();
        expect(extractOriginatorSocketId([])).toBeNull();
        expect(extractOriginatorSocketId({ socketId: null })).toBeNull();
        expect(extractOriginatorSocketId({ socketId: 12 })).toBeNull();
        expect(extractOriginatorSocketId({ meta: { 'X-Socket-ID': '' } })).toBeNull();
        expect(extractOriginatorSocketId({ headers: 'nope' })).toBeNull();
    });

    test('swallows unexpected accessor errors', () => {
        const event = {};
        Object.defineProperty(event, 'socketId', {
            get() {
                throw new Error('boom');
            },
        });

        expect(extractOriginatorSocketId(event)).toBeNull();
    });
});

describe('normalizeSocketId', () => {
    test('trims usable strings and rejects everything else', () => {
        expect(normalizeSocketId('  abc  ')).toBe('abc');
        expect(normalizeSocketId('')).toBeNull();
        expect(normalizeSocketId('   ')).toBeNull();
        expect(normalizeSocketId(null)).toBeNull();
        expect(normalizeSocketId(1)).toBeNull();
    });
});
