const express = require('express');
const request = require('supertest');
const eventContext = require('../../middleware/eventContext');

const { buildEventContext, getEventContext } = eventContext;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function fakeRequest(headers = {}, user) {
    const lower = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
    return {
        headers: lower,
        user,
        get: (name) => lower[name.toLowerCase()],
    };
}

describe('middleware/eventContext', () => {
    describe('buildEventContext', () => {
        test('reads socket id, correlation id and actor id', () => {
            const context = buildEventContext(fakeRequest({
                'X-Socket-ID': '  sock-1 ',
                'X-Correlation-ID': ' corr-1 ',
            }, { id: 'user-1' }));

            expect(context).toEqual({
                socketId: 'sock-1',
                correlationId: 'corr-1',
                actorId: 'user-1',
            });
        });

        test('defaults to a generated correlation id and null ids', () => {
            const context = buildEventContext(fakeRequest());

            expect(context.socketId).toBeNull();
            expect(context.actorId).toBeNull();
            expect(context.correlationId).toMatch(UUID_PATTERN);
        });

        test('treats blank headers as missing', () => {
            const context = buildEventContext(fakeRequest({
                'X-Socket-ID': '   ',
                'X-Correlation-ID': '   ',
            }));

            expect(context.socketId).toBeNull();
            expect(context.correlationId).toMatch(UUID_PATTERN);
        });

        test('works with plain header objects without req.get', () => {
            const context = buildEventContext({ headers: { 'x-socket-id': 'sock-2' } });

            expect(context.socketId).toBe('sock-2');
        });
    });

    describe('middleware', () => {
        test('sets req.eventContext and calls next', () => {
            const req = fakeRequest({ 'X-Socket-ID': 'sock-1' });
            const next = jest.fn();

            eventContext(req, {}, next);

            expect(next).toHaveBeenCalledTimes(1);
            expect(req.eventContext).toMatchObject({ socketId: 'sock-1' });
        });

        test('reads headers through express', async () => {
            const app = express();
            app.use(eventContext);
            app.get('/ctx', (req, res) => res.json(req.eventContext));

            const response = await request(app)
                .get('/ctx')
                .set('X-Socket-ID', 'sock-3')
                .set('X-Correlation-ID', 'corr-3');

            expect(response.body).toEqual({ socketId: 'sock-3', correlationId: 'corr-3', actorId: null });
        });
    });

    describe('getEventContext', () => {
        test('uses req.user set after the middleware ran', () => {
            const req = fakeRequest({ 'X-Correlation-ID': 'corr-1' });
            eventContext(req, {}, () => {});
            req.user = { id: 'user-2' };

            expect(getEventContext(req)).toEqual({
                socketId: null,
                correlationId: 'corr-1',
                actorId: 'user-2',
            });
        });

        test('builds a context when the middleware was not mounted', () => {
            const req = fakeRequest({ 'X-Socket-ID': 'sock-4' }, { id: 'user-4' });

            expect(getEventContext(req)).toMatchObject({ socketId: 'sock-4', actorId: 'user-4' });
        });

        test('keeps the stored actor when req.user is absent', () => {
            const req = { eventContext: { socketId: null, correlationId: 'c', actorId: 'user-5' } };

            expect(getEventContext(req).actorId).toBe('user-5');
        });
    });
});
