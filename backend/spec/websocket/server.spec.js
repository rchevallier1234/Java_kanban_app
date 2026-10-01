const http = require('node:http');
const WebSocket = require('ws');
const {
    createWebsocketServer,
    createTokenAuthenticator,
    createProjectAuthorizer,
    parseCookies,
} = require('../../websocket/server');
const { handleWebsocketEvent } = require('../../websocket/handler');

const ORIGIN = 'http://localhost:3001';
const TOKENS = { 'token-owner': 'owner', 'token-member': 'member', 'token-outsider': 'outsider' };
const MEMBERS = { p1: ['owner', 'member'], p2: ['owner', 'member'] };

const silentLogger = { info: () => {}, warn: () => {}, error: () => {} };

function waitFor(predicate, { timeoutMs = 2000, intervalMs = 5 } = {}) {
    return new Promise((resolve, reject) => {
        const startedAt = Date.now();
        const check = () => {
            if (predicate()) {
                resolve();
                return;
            }
            if (Date.now() - startedAt > timeoutMs) {
                reject(new Error('waitFor timed out'));
                return;
            }
            setTimeout(check, intervalMs);
        };
        check();
    });
}

function httpGet(port, path) {
    return new Promise((resolve, reject) => {
        const request = http.get({ host: '127.0.0.1', port, path, agent: false }, (response) => {
            let body = '';
            response.on('data', (chunk) => { body += chunk; });
            response.on('end', () => resolve({ status: response.statusCode, body }));
        });
        request.on('error', reject);
    });
}

describe('websocket/server', () => {
    let server;
    let port;
    let clients;
    let authorizeProject;

    function url(path = '/ws') {
        return `ws://127.0.0.1:${port}${path}`;
    }

    function openRaw({ token, origin = ORIGIN, path, options = {} } = {}) {
        const headers = token ? { Cookie: `theme=dark; access_token=${token}` } : {};
        const ws = new WebSocket(url(path), { origin, headers, ...options });
        clients.push(ws);
        return ws;
    }

    function expectRejected(options) {
        const ws = openRaw(options);
        return new Promise((resolve, reject) => {
            ws.on('open', () => reject(new Error('connection should have been rejected')));
            ws.on('error', (error) => resolve(error.message));
        });
    }

    async function connect(token) {
        const ws = openRaw({ token });
        const inbox = [];
        const waiters = [];

        ws.on('message', (data) => {
            const message = JSON.parse(data.toString());
            const waiter = waiters.shift();
            if (waiter) {
                waiter(message);
            } else {
                inbox.push(message);
            }
        });

        const client = {
            ws,
            next(timeoutMs = 2000) {
                if (inbox.length > 0) {
                    return Promise.resolve(inbox.shift());
                }
                return new Promise((resolve, reject) => {
                    const timer = setTimeout(() => {
                        const index = waiters.indexOf(onMessage);
                        if (index !== -1) waiters.splice(index, 1);
                        reject(new Error('no message received'));
                    }, timeoutMs);
                    function onMessage(message) {
                        clearTimeout(timer);
                        resolve(message);
                    }
                    waiters.push(onMessage);
                });
            },
            send(message) {
                ws.send(typeof message === 'string' ? message : JSON.stringify(message));
            },
            async subscribe(projectId) {
                client.send({ type: 'subscribe', projectId });
                return client.next();
            },
        };

        const connected = await client.next();
        expect(connected).toEqual({ type: 'connected', socketId: expect.any(String) });
        client.socketId = connected.socketId;
        return client;
    }

    function publish(event) {
        return handleWebsocketEvent({
            correlationId: 'corr-1',
            actorId: 'owner',
            occurredAt: '2026-09-30T12:00:00.000Z',
            payload: {},
            ...event,
        }, { rooms: server.rooms, logger: silentLogger });
    }

    async function startServer(overrides = {}) {
        let counter = 0;
        server = createWebsocketServer({
            port: 0,
            host: '127.0.0.1',
            allowedOrigin: ORIGIN,
            authenticate: (request) => TOKENS[parseCookies(request.headers.cookie).access_token] || null,
            authorizeProject,
            heartbeatIntervalMs: 0,
            createSocketId: () => `socket-${++counter}`,
            logger: silentLogger,
            ...overrides,
        });
        port = await server.start();
    }

    beforeEach(async () => {
        clients = [];
        authorizeProject = jest.fn(async (projectId, userId) => {
            if (projectId === 'boom') {
                throw new Error('db down');
            }
            return (MEMBERS[projectId] || []).includes(userId);
        });
        await startServer();
    });

    afterEach(async () => {
        for (const ws of clients) {
            ws.removeAllListeners('error');
            ws.on('error', () => {});
            ws.terminate();
        }
        await server.stop();
    });

    describe('handshake', () => {
        test('rejects connections without a token with 401', async () => {
            await expect(expectRejected({})).resolves.toMatch(/401/);
        });

        test('rejects connections with an invalid token with 401', async () => {
            await expect(expectRejected({ token: 'forged' })).resolves.toMatch(/401/);
        });

        test('rejects a foreign Origin with 403 before authenticating', async () => {
            const authenticate = jest.fn(() => 'owner');
            await server.stop();
            await startServer({ authenticate });

            await expect(expectRejected({ token: 'token-owner', origin: 'http://evil.test' })).resolves.toMatch(/403/);
            expect(authenticate).not.toHaveBeenCalled();
        });

        test('rejects unknown paths with 404', async () => {
            await expect(expectRejected({ token: 'token-owner', path: '/other' })).resolves.toMatch(/404/);
        });

        test('treats a throwing authenticator as 401', async () => {
            await server.stop();
            await startServer({ authenticate: () => { throw new Error('bad'); } });

            await expect(expectRejected({ token: 'token-owner' })).resolves.toMatch(/401/);
        });

        test('sends a connected message with a socket id', async () => {
            const client = await connect('token-owner');

            expect(client.socketId).toBe('socket-1');
        });
    });

    describe('subscriptions', () => {
        test('member subscribes and joins the project room', async () => {
            const client = await connect('token-member');

            await expect(client.subscribe('p1')).resolves.toEqual({ type: 'subscribed', projectId: 'p1' });
            expect(authorizeProject).toHaveBeenCalledWith('p1', 'member');
            expect(server.rooms.list('p1').map((socket) => socket.id)).toEqual(['socket-1']);
        });

        test('numeric project ids are normalized to strings', async () => {
            MEMBERS['7'] = ['owner'];
            const client = await connect('token-owner');

            await expect(client.subscribe(7)).resolves.toEqual({ type: 'subscribed', projectId: '7' });
            delete MEMBERS['7'];
        });

        test('non-member gets FORBIDDEN and joins no room', async () => {
            const client = await connect('token-outsider');

            await expect(client.subscribe('p1')).resolves.toEqual({ type: 'error', code: 'FORBIDDEN', projectId: 'p1' });
            expect(server.rooms.list('p1')).toEqual([]);
        });

        test('membership check failure returns INTERNAL_ERROR', async () => {
            const client = await connect('token-owner');

            await expect(client.subscribe('boom')).resolves.toEqual({ type: 'error', code: 'INTERNAL_ERROR', projectId: 'boom' });
        });

        test('unsubscribe leaves the room', async () => {
            const client = await connect('token-owner');
            await client.subscribe('p1');

            client.send({ type: 'unsubscribe' });

            await expect(client.next()).resolves.toEqual({ type: 'unsubscribed' });
            expect(server.rooms.list('p1')).toEqual([]);
        });

        test('closing the socket leaves the room', async () => {
            const client = await connect('token-owner');
            await client.subscribe('p1');

            client.ws.close();

            await waitFor(() => server.rooms.list('p1').length === 0);
        });

        test.each([
            ['invalid JSON', 'not json'],
            ['a JSON array', '[]'],
            ['a subscribe without projectId', { type: 'subscribe' }],
            ['a blank projectId', { type: 'subscribe', projectId: '  ' }],
            ['an unknown type', { type: 'createTask' }],
        ])('replies BAD_MESSAGE to %s', async (_label, message) => {
            const client = await connect('token-owner');

            client.send(message);

            await expect(client.next()).resolves.toEqual({ type: 'error', code: 'BAD_MESSAGE' });
        });
    });

    describe('broadcast through handleWebsocketEvent', () => {
        test('member receives the frame and the originator is excluded', async () => {
            const owner = await connect('token-owner');
            const member = await connect('token-member');
            await owner.subscribe('p1');
            await member.subscribe('p1');

            const result = publish({
                type: 'TaskMoved',
                projectId: 'p1',
                socketId: owner.socketId,
                payload: { task: { id: 't1', column_id: 'c2' } },
            });

            expect(result.recipients).toEqual([member.socketId]);
            await expect(member.next()).resolves.toEqual({
                type: 'TaskMoved',
                projectId: 'p1',
                payload: { task: { id: 't1', column_id: 'c2' } },
                actorId: 'owner',
                correlationId: 'corr-1',
                occurredAt: '2026-09-30T12:00:00.000Z',
            });

            publish({ type: 'TaskDeleted', projectId: 'p1', payload: { taskId: 't1' } });

            await expect(owner.next()).resolves.toMatchObject({ type: 'TaskDeleted' });
            await expect(member.next()).resolves.toMatchObject({ type: 'TaskDeleted' });
        });

        test('sockets in other projects or not subscribed receive nothing', async () => {
            const owner = await connect('token-owner');
            const idle = await connect('token-member');
            await owner.subscribe('p2');

            publish({ type: 'TaskCreated', projectId: 'p1', payload: { task: { id: 't1' } } });
            publish({ type: 'TaskCreated', projectId: 'p2', payload: { task: { id: 't2' } } });

            await expect(owner.next()).resolves.toMatchObject({ projectId: 'p2', payload: { task: { id: 't2' } } });
            await expect(idle.next(100)).rejects.toThrow('no message received');
        });

        test('subscribing to another project switches rooms', async () => {
            const client = await connect('token-owner');
            await client.subscribe('p1');
            await expect(client.subscribe('p2')).resolves.toEqual({ type: 'subscribed', projectId: 'p2' });

            expect(server.rooms.list('p1')).toEqual([]);
            expect(server.rooms.list('p2')).toHaveLength(1);

            publish({ type: 'ColumnCreated', projectId: 'p1', payload: { column: { id: 'c1' } } });
            publish({ type: 'ColumnCreated', projectId: 'p2', payload: { column: { id: 'c2' } } });

            await expect(client.next()).resolves.toMatchObject({ projectId: 'p2' });
        });

        test('a forbidden subscribe keeps the current room', async () => {
            MEMBERS.p3 = [];
            const client = await connect('token-owner');
            await client.subscribe('p1');

            await expect(client.subscribe('p3')).resolves.toMatchObject({ code: 'FORBIDDEN' });
            expect(server.rooms.list('p1')).toHaveLength(1);
            delete MEMBERS.p3;
        });

        test('MemberRemoved is broadcast then the removed user is evicted', async () => {
            const owner = await connect('token-owner');
            const member = await connect('token-member');
            await owner.subscribe('p1');
            await member.subscribe('p1');

            const result = publish({
                type: 'MemberRemoved',
                projectId: 'p1',
                socketId: owner.socketId,
                payload: { userId: 'member' },
            });

            expect(result.evictedSocketIds).toEqual([member.socketId]);
            await expect(member.next()).resolves.toMatchObject({
                type: 'MemberRemoved',
                projectId: 'p1',
                payload: { userId: 'member' },
            });
            expect(server.rooms.list('p1').map((socket) => socket.id)).toEqual([owner.socketId]);

            publish({ type: 'TaskCreated', projectId: 'p1', payload: { task: { id: 't9' } } });

            await expect(owner.next()).resolves.toMatchObject({ type: 'TaskCreated' });
            await expect(member.next(100)).rejects.toThrow('no message received');
        });

        test('a removed user who originated the event still gets a final frame', async () => {
            const owner = await connect('token-owner');
            const member = await connect('token-member');
            await owner.subscribe('p1');
            await member.subscribe('p1');

            publish({
                type: 'MemberRemoved',
                projectId: 'p1',
                socketId: member.socketId,
                payload: { userId: 'member' },
            });

            await expect(owner.next()).resolves.toMatchObject({ type: 'MemberRemoved' });
            await expect(member.next()).resolves.toMatchObject({ type: 'MemberRemoved' });
            expect(server.rooms.list('p1')).toHaveLength(1);
        });

        test('an evicted socket can no longer receive events after re-subscribe is refused', async () => {
            const member = await connect('token-member');
            await member.subscribe('p1');
            MEMBERS.p1 = ['owner'];

            try {
                publish({ type: 'MemberRemoved', projectId: 'p1', payload: { userId: 'member' } });
                await member.next();

                await expect(member.subscribe('p1')).resolves.toMatchObject({ code: 'FORBIDDEN' });
                expect(server.rooms.list('p1')).toEqual([]);
            } finally {
                MEMBERS.p1 = ['owner', 'member'];
            }
        });
    });

    describe('http endpoints', () => {
        test('GET /health returns 200 with the connection count', async () => {
            await connect('token-owner');

            const response = await httpGet(port, '/health');

            expect(response.status).toBe(200);
            expect(JSON.parse(response.body)).toEqual({ status: 'ok', connections: 1 });
        });

        test('other paths return 404', async () => {
            const response = await httpGet(port, '/nope');

            expect(response.status).toBe(404);
        });
    });

    describe('lifecycle', () => {
        test('exposes the bound port and stops idempotently', async () => {
            expect(server.port).toBe(port);

            await server.stop();
            await expect(server.stop()).resolves.toBeUndefined();
            expect(server.port).toBeNull();
        });

        test('start rejects when the port is already in use', async () => {
            const other = createWebsocketServer({
                port,
                host: '127.0.0.1',
                authenticate: () => null,
                authorizeProject,
                logger: silentLogger,
            });

            await expect(other.start()).rejects.toMatchObject({ code: 'EADDRINUSE' });
            await other.stop();
        });

        test('stop terminates connected clients', async () => {
            const client = await connect('token-owner');
            const closed = new Promise((resolve) => client.ws.once('close', resolve));

            await server.stop();

            await closed;
        });

        test('heartbeat terminates sockets that stop answering pings', async () => {
            await server.stop();
            await startServer({ heartbeatIntervalMs: 20 });

            const alive = await connect('token-owner');
            const silent = openRaw({ token: 'token-member', options: { autoPong: false } });
            const silentClosed = new Promise((resolve) => silent.once('close', resolve));

            await silentClosed;
            expect(alive.ws.readyState).toBe(WebSocket.OPEN);
        });
    });
});

describe('websocket/server helpers', () => {
    test('parseCookies parses, decodes and keeps the first value', () => {
        expect(parseCookies('a=1; access_token=%7Babc%7D; b="quoted"; a=2; junk; =x')).toEqual({
            a: '1',
            access_token: '{abc}',
            b: 'quoted',
        });
        expect(parseCookies(undefined)).toEqual({});
        expect(parseCookies('bad=%E0%A4%A')).toEqual({ bad: '%E0%A4%A' });
    });

    test('createTokenAuthenticator returns the token subject', () => {
        const verify = jest.fn((token) => {
            if (token !== 'good') {
                throw new Error('invalid');
            }
            return { sub: 42 };
        });
        const authenticate = createTokenAuthenticator({ verify });

        expect(authenticate({ headers: { cookie: 'access_token=good' } })).toBe('42');
        expect(authenticate({ headers: { cookie: 'access_token=bad' } })).toBeNull();
        expect(authenticate({ headers: {} })).toBeNull();
        expect(createTokenAuthenticator({ verify: () => ({}) })({ headers: { cookie: 'access_token=x' } })).toBeNull();
    });

    test('createProjectAuthorizer uses getProjectForUser', async () => {
        const getProjectForUser = jest.fn(async (projectId) => (projectId === 'p1' ? { id: 'p1' } : null));
        const Repository = jest.fn(function Repository(pool) {
            this.pool = pool;
            this.getProjectForUser = getProjectForUser;
        });
        const database = { getPool: () => 'pool' };
        const authorize = createProjectAuthorizer({ database, Repository });

        await expect(authorize('p1', 'u1')).resolves.toBe(true);
        await expect(authorize('p2', 'u1')).resolves.toBe(false);
        expect(Repository).toHaveBeenCalledWith('pool');
        expect(getProjectForUser).toHaveBeenCalledWith('p1', 'u1');
    });
});
