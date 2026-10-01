const http = require('node:http');
const { randomUUID } = require('node:crypto');
const { WebSocketServer } = require('ws');
const { verifyAccessToken } = require('../services/tokenService');
const { KanbanRepository } = require('../db/kanban');
const { createBoardRooms, isSocketConnected } = require('./rooms');

const WEBSOCKET_PATH = '/ws';
const DEFAULT_WEBSOCKET_PORT = 3002;
const DEFAULT_FRONTEND_ORIGIN = 'http://localhost:3001';
const DEFAULT_HEARTBEAT_INTERVAL_MS = 30000;
const AUTH_COOKIE = 'access_token';

function parseCookies(header) {
    const cookies = {};
    if (typeof header !== 'string' || header === '') {
        return cookies;
    }

    for (const part of header.split(';')) {
        const separator = part.indexOf('=');
        if (separator === -1) {
            continue;
        }

        const name = part.slice(0, separator).trim();
        if (name === '' || Object.prototype.hasOwnProperty.call(cookies, name)) {
            continue;
        }

        let value = part.slice(separator + 1).trim();
        if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
            value = value.slice(1, -1);
        }

        try {
            cookies[name] = decodeURIComponent(value);
        } catch {
            cookies[name] = value;
        }
    }

    return cookies;
}

function createTokenAuthenticator({ verify = verifyAccessToken } = {}) {
    return function authenticate(request) {
        const token = parseCookies(request.headers.cookie)[AUTH_COOKIE];
        if (!token) {
            return null;
        }

        try {
            const payload = verify(token);
            return payload && payload.sub ? String(payload.sub) : null;
        } catch {
            return null;
        }
    };
}

function createProjectAuthorizer({
    database = require('../db'),
    Repository = KanbanRepository,
} = {}) {
    return async function authorizeProject(projectId, userId) {
        const repository = new Repository(database.getPool());
        const project = await repository.getProjectForUser(projectId, userId);
        return Boolean(project);
    };
}

function normalizeProjectId(value) {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return String(value);
    }

    if (typeof value !== 'string') {
        return null;
    }

    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
}

function rejectUpgrade(socket, statusCode) {
    const reason = http.STATUS_CODES[statusCode] || 'Error';

    if (socket.writable) {
        socket.write(
            `HTTP/1.1 ${statusCode} ${reason}\r\n`
            + 'Connection: close\r\n'
            + 'Content-Type: text/plain\r\n'
            + `Content-Length: ${Buffer.byteLength(reason)}\r\n`
            + '\r\n'
            + reason,
        );
    }

    socket.destroy();
}

function sendJson(socket, message) {
    if (!isSocketConnected(socket)) {
        return;
    }

    socket.send(JSON.stringify(message));
}

function logWith(logger, level, ...args) {
    const fn = typeof logger[level] === 'function' ? logger[level] : logger.info;
    if (typeof fn === 'function') {
        fn.apply(logger, args);
    }
}

function createWebsocketServer({
    port = Number(process.env.WEBSOCKET_PORT || DEFAULT_WEBSOCKET_PORT),
    host,
    rooms = createBoardRooms(),
    authenticate = createTokenAuthenticator(),
    authorizeProject = createProjectAuthorizer(),
    allowedOrigin = process.env.FRONTEND_ORIGIN || DEFAULT_FRONTEND_ORIGIN,
    heartbeatIntervalMs = DEFAULT_HEARTBEAT_INTERVAL_MS,
    createSocketId = randomUUID,
    logger = console,
} = {}) {
    const httpServer = http.createServer((request, response) => {
        const { pathname } = new URL(request.url, 'http://localhost');

        if (request.method === 'GET' && pathname === '/health') {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({ status: 'ok', connections: wss.clients.size }));
            return;
        }

        response.writeHead(404, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ error: 'Not found' }));
    });
    const wss = new WebSocketServer({ noServer: true, path: WEBSOCKET_PATH });
    let heartbeat = null;

    function leaveCurrentRoom(socket) {
        if (socket.projectId != null) {
            rooms.leave(socket.projectId, socket.id);
        }
        socket.projectId = null;
    }

    async function handleSubscribe(socket, projectId) {
        const sequence = ++socket.subscribeSequence;
        let authorized = false;

        try {
            authorized = await authorizeProject(projectId, socket.userId);
        } catch (error) {
            logWith(logger, 'error', `[websocket] membership check failed for project ${projectId}:`, error.message || error);
            if (sequence === socket.subscribeSequence) {
                sendJson(socket, { type: 'error', code: 'INTERNAL_ERROR', projectId });
            }
            return;
        }

        if (sequence !== socket.subscribeSequence || !isSocketConnected(socket)) {
            return;
        }

        if (!authorized) {
            sendJson(socket, { type: 'error', code: 'FORBIDDEN', projectId });
            return;
        }

        if (socket.projectId !== projectId) {
            leaveCurrentRoom(socket);
        }
        rooms.join(projectId, socket);
        socket.projectId = projectId;
        sendJson(socket, { type: 'subscribed', projectId });
    }

    function handleUnsubscribe(socket) {
        socket.subscribeSequence += 1;
        leaveCurrentRoom(socket);
        sendJson(socket, { type: 'unsubscribed' });
    }

    function handleMessage(socket, data, isBinary) {
        let message;

        try {
            message = isBinary ? null : JSON.parse(data.toString());
        } catch {
            message = null;
        }

        if (!message || typeof message !== 'object' || Array.isArray(message)) {
            sendJson(socket, { type: 'error', code: 'BAD_MESSAGE' });
            return;
        }

        if (message.type === 'subscribe') {
            const projectId = normalizeProjectId(message.projectId);
            if (!projectId) {
                sendJson(socket, { type: 'error', code: 'BAD_MESSAGE' });
                return;
            }

            handleSubscribe(socket, projectId);
            return;
        }

        if (message.type === 'unsubscribe') {
            handleUnsubscribe(socket);
            return;
        }

        sendJson(socket, { type: 'error', code: 'BAD_MESSAGE' });
    }

    wss.on('connection', (socket, request, userId) => {
        socket.id = createSocketId();
        socket.userId = userId;
        socket.projectId = null;
        socket.subscribeSequence = 0;
        socket.isAlive = true;

        socket.on('pong', () => {
            socket.isAlive = true;
        });
        socket.on('message', (data, isBinary) => handleMessage(socket, data, isBinary));
        socket.on('close', () => {
            socket.subscribeSequence += 1;
            leaveCurrentRoom(socket);
        });
        socket.on('error', (error) => {
            logWith(logger, 'error', `[websocket] socket ${socket.id} error:`, error.message || error);
        });

        sendJson(socket, { type: 'connected', socketId: socket.id });
    });

    httpServer.on('upgrade', async (request, socket, head) => {
        socket.on('error', () => {});

        const { pathname } = new URL(request.url, 'http://localhost');
        if (pathname !== WEBSOCKET_PATH) {
            rejectUpgrade(socket, 404);
            return;
        }

        if (request.headers.origin !== allowedOrigin) {
            rejectUpgrade(socket, 403);
            return;
        }

        let userId = null;
        try {
            userId = await authenticate(request);
        } catch {
            userId = null;
        }

        if (!userId) {
            rejectUpgrade(socket, 401);
            return;
        }

        wss.handleUpgrade(request, socket, head, (websocket) => {
            wss.emit('connection', websocket, request, String(userId));
        });
    });

    function startHeartbeat() {
        if (!heartbeatIntervalMs || heartbeatIntervalMs <= 0) {
            return;
        }

        heartbeat = setInterval(() => {
            for (const socket of wss.clients) {
                if (!socket.isAlive) {
                    socket.terminate();
                    continue;
                }

                socket.isAlive = false;
                try {
                    socket.ping();
                } catch {
                    socket.terminate();
                }
            }
        }, heartbeatIntervalMs);

        if (typeof heartbeat.unref === 'function') {
            heartbeat.unref();
        }
    }

    function start() {
        return new Promise((resolve, reject) => {
            const onError = (error) => {
                httpServer.off('listening', onListening);
                reject(error);
            };
            const onListening = () => {
                httpServer.off('error', onError);
                startHeartbeat();
                logWith(logger, 'info', `[websocket] server listening on port ${httpServer.address().port}${WEBSOCKET_PATH}`);
                resolve(httpServer.address().port);
            };

            httpServer.once('error', onError);
            httpServer.once('listening', onListening);
            httpServer.listen(port, host);
        });
    }

    function stop() {
        if (heartbeat) {
            clearInterval(heartbeat);
            heartbeat = null;
        }

        for (const socket of wss.clients) {
            socket.terminate();
        }

        return new Promise((resolve, reject) => {
            wss.close();

            if (!httpServer.listening) {
                resolve();
                return;
            }

            httpServer.close((error) => (error ? reject(error) : resolve()));
        });
    }

    return {
        start,
        stop,
        rooms,
        httpServer,
        wss,
        get port() {
            const address = httpServer.address();
            return address && typeof address === 'object' ? address.port : null;
        },
    };
}

module.exports = {
    createWebsocketServer,
    createTokenAuthenticator,
    createProjectAuthorizer,
    parseCookies,
    WEBSOCKET_PATH,
    DEFAULT_WEBSOCKET_PORT,
    DEFAULT_HEARTBEAT_INTERVAL_MS,
};
