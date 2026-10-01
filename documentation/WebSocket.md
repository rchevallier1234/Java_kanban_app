# WebSocket Handler (Redis Consumer 1)

This document describes the **WebSocket Handler**: the process that turns domain events published on Redis into WebSocket frames for every browser connected to the same project board.

The WebSocket Handler is **Consumer 1**. Consumer 2 is the [Notifier](./Notifier.md). They share Redis as transport and nothing else.

---

## Table of Contents

- [Purpose](#purpose)
- [How to run](#how-to-run)
- [Connecting](#connecting)
- [Handshake rejections](#handshake-rejections)
- [Control messages](#control-messages)
- [Error codes](#error-codes)
- [Frame format](#frame-format)
- [Event types](#event-types)
- [Originator exclusion](#originator-exclusion)
- [MemberRemoved eviction](#memberremoved-eviction)
- [Heartbeat and reconnection](#heartbeat-and-reconnection)
- [Optimistic move and rollback](#optimistic-move-and-rollback)
- [Tests](#tests)
- [Related documentation](#related-documentation)

---

## Purpose

When a user changes a board (task, column, membership), the REST API persists the change and publishes a domain event on Redis. The WebSocket Handler:

1. Subscribes to **every** `domain.events.<Type>` channel (`WEBSOCKET_SUBSCRIBED_CHANNELS` in `backend/events/channels.js`) with the `websocket-handler` consumer group.
2. Deserializes each message (`backend/events/deserialize.js`). Invalid payloads are logged and skipped; the loop continues.
3. Converts the event into a JSON frame and sends it to the sockets in the project's **room**, excluding the socket that emitted the HTTP command.

Rules:

1. **HTTP is the only write path.** The WebSocket only carries read-only control messages (`subscribe`, `unsubscribe`). There is no mutation over WebSocket.
2. The handler runs as its **own process** (`backend/websocket.js`, Compose service `websocket-handler`), not inside the REST API.
3. A room is one project. A socket belongs to **at most one** room at a time.
4. Joining a room requires project membership: `KanbanRepository.getProjectForUser(projectId, userId)` (owner or row in `project_members`). This is why the handler needs MySQL.

Source layout:

| File | Responsibility |
|---|---|
| `backend/websocket.js` | Process entrypoint (loads `.env`, starts the handler, registers `SIGINT` / `SIGTERM` / `SIGUSR2`) |
| `backend/websocket/run.js` | `startWebsocketHandler`: `db.init()`, start the server, then the Redis subscriber; `stop()` closes server, subscriber, database |
| `backend/websocket/server.js` | HTTP + `ws` server: upgrade checks, cookie auth, control messages, heartbeat, `/health` |
| `backend/websocket/rooms.js` | In-memory rooms (`join`, `leave`, `list`, `get`, `evictUser`) |
| `backend/websocket/subscriber.js` | Redis subscription with reconnect, per-message `try/catch` |
| `backend/websocket/handler.js` | Event to frame, broadcast, `MemberRemoved` eviction |
| `backend/websocket/broadcast.js` | Room fan-out with originator exclusion |
| `frontend/static/js/board-sync.js` | Browser client (`createBoardSync`) and pure reducer (`applyBoardEvent`) |

---

## How to run

Environment (`websocket-handler` service):

| Variable | Default | Meaning |
|---|---|---|
| `WEBSOCKET_PORT` | `3002` | HTTP / WebSocket listen port |
| `FRONTEND_ORIGIN` | `http://localhost:3001` | Only `Origin` accepted on the upgrade request |
| `JWT_SECRET` | dev fallback outside production | Must be **the same value as the REST API**, used to verify the `access_token` cookie |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DB` | `MYSQL_PORT=3306` | Membership checks on `subscribe` (required, the process does not start without them) |
| `REDIS_HOST` | `127.0.0.1` | Redis host |
| `REDIS_PORT` | `6379` | Redis port |
| `WEBSOCKET_CONSUMER_GROUP` | `websocket-handler` | Consumer group identity (must not be `notifier`) |

`WEBSOCKET_PORT` and `FRONTEND_ORIGIN` are listed in `.env.example`. The browser reads the URL from `WS_URL` in `frontend/static/js/config.js` (`ws://localhost:3002/ws`).

Local:

```bash
npm run websocket --prefix backend
```

Development (auto-reload):

```bash
npm run dev:websocket --prefix backend
```

Docker:

```bash
docker compose up websocket-handler
```

In Compose the service publishes `${WEBSOCKET_PORT:-3002}:3002`, waits for `mysql` and `redis` to be healthy, and has a healthcheck on `GET /health`. Grafana was moved to host port **3003** to free 3002.

The API (`backend` / `npm run dev`) does **not** start this process. The API only publishes; it keeps working if the handler is down (events are simply not delivered live).

Health endpoint:

```
GET http://localhost:3002/health
200 {"status":"ok","connections":<number of open sockets>}
```

Any other plain HTTP request returns `404 {"error":"Not found"}`.

---

## Connecting

```
ws://localhost:3002/ws
```

Authentication reuses the REST session:

- The browser sends the `access_token` cookie set by `/auth/login`. The cookie is `SameSite=Lax`; `localhost:3001` and `localhost:3002` are same-site, so the browser attaches it to the upgrade request.
- The token is verified with `verifyAccessToken` (`backend/services/tokenService.js`). Its `sub` claim becomes `socket.userId`.
- The `Origin` header must equal `FRONTEND_ORIGIN` exactly.

On success the server assigns a random UUID to the socket and sends:

```json
{ "type": "connected", "socketId": "3f0c1c9e-5a8b-4d8e-9a57-2b1f6c0d4e21" }
```

The client stores this `socketId` and sends it as `X-Socket-ID` on every REST call (`apiFetch` in `frontend/static/js/common.js`). A new connection always receives a new `socketId`.

---

## Handshake rejections

Upgrade requests are checked in this order. A rejected request receives a plain HTTP response and the TCP socket is destroyed; no WebSocket is opened.

| Condition | Status |
|---|---|
| Path is not `/ws` | `404 Not Found` |
| `Origin` differs from `FRONTEND_ORIGIN` | `403 Forbidden` |
| No `access_token` cookie, invalid or expired token, or token without `sub` | `401 Unauthorized` |

---

## Control messages

Client to server, JSON text frames:

| Message | Effect | Reply |
|---|---|---|
| `{ "type": "subscribe", "projectId": "<id>" }` | Checks membership, leaves the previous room if different, joins the project room | `{ "type": "subscribed", "projectId": "<id>" }` |
| `{ "type": "unsubscribe" }` | Leaves the current room | `{ "type": "unsubscribed" }` |

Notes:

- `projectId` may be a string or a number; it is trimmed and compared as a string.
- Subscribing is idempotent. Subscribing to another project moves the socket (one room per socket).
- If several `subscribe` messages are in flight, only the **last one** is applied; replies to older ones are dropped. `unsubscribe` and socket close also cancel a pending `subscribe`.
- Closing the socket leaves its room.

---

## Error codes

Server to client:

```json
{ "type": "error", "code": "FORBIDDEN", "projectId": "<id>" }
```

| Code | When | `projectId` |
|---|---|---|
| `FORBIDDEN` | `subscribe` to a project the user is neither owner nor member of (or that does not exist) | yes |
| `BAD_MESSAGE` | Binary frame, invalid JSON, non-object message, unknown `type`, or `subscribe` without a usable `projectId` | no |
| `INTERNAL_ERROR` | The membership query failed (for example MySQL unavailable) | yes |

An error never closes the socket. The socket stays in its previous room (or none).

---

## Frame format

Every domain event delivered to a room has the same shape (`toWebsocketFrame` in `backend/websocket/handler.js`):

```json
{
  "type": "TaskMoved",
  "projectId": "9a4a3052-93cd-49a9-bc06-d311858312d3",
  "payload": { "task": { "id": "a178a10e-...", "column_id": "607750d5-...", "title": "..." } },
  "actorId": "20ad6810-9bb0-4fe4-9375-831081867cbb",
  "correlationId": "7d2b6a4e-1c3f-4b8a-9e0d-5f6a7b8c9d0e",
  "occurredAt": "2026-09-30T14:00:00.000Z"
}
```

It is derived from the envelope published on Redis by `backend/events/publisher.js`:

```json
{
  "type": "TaskMoved",
  "eventId": "uuid",
  "correlationId": "uuid",
  "projectId": "p1",
  "actorId": "u1",
  "socketId": "s-abc",
  "occurredAt": "ISO-8601",
  "payload": { "task": {} }
}
```

- `correlationId` comes from the `X-Correlation-ID` request header, or a random UUID. `actorId` is the authenticated user. `socketId` comes from `X-Socket-ID` (`backend/middleware/eventContext.js`).
- `eventId` and `socketId` are **not** forwarded to browsers.
- `TaskAssigned` also carries the Notifier fields (`taskId`, `assigneeId`, `assignedBy`, `previousAssigneeId`) at the top level of the envelope; the frame only keeps `payload`.
- Events are published **only after** a successful persist. A `4xx` / `5xx` response never produces an event. Publishing never fails the HTTP request: a Redis error is logged and the response is still sent.

---

## Event types

One Redis channel per type: `domain.events.<Type>`. "Delta" means the client patches its local project state with `applyBoardEvent`; "refetch" means it reloads `GET /api/projects/:id`.

| Event | Triggering endpoint | Payload | Client handling |
|---|---|---|---|
| `TaskCreated` | `POST /api/projects/:projectId/tasks` | `{ task }` | Delta: insert the task in `task.column_id`, ordered by `created_at` |
| `TaskUpdated` | `PATCH /api/tasks/:id` | `{ task }` | Delta: replace the task (merged with the local copy) |
| `TaskMoved` | `PATCH /api/tasks/:id/status` | `{ task }` | Delta: remove from the old column, insert in `task.column_id` |
| `TaskAssigned` | `POST /api/projects/:projectId/tasks` with an assignee, `PATCH /api/tasks/:id` with `assignedTo` / `assigned_to` | `{ task }` | Delta, same as `TaskUpdated` (also consumed by the Notifier) |
| `TaskDeleted` | `DELETE /api/tasks/:id` | `{ taskId }` | Delta: remove the task |
| `ColumnCreated` | `POST /api/projects/:projectId/columns` | `{ column }` | Refetch |
| `ColumnRenamed` | `PATCH /api/columns/:id` | `{ column }` | Refetch |
| `ColumnsReordered` | `PATCH /api/projects/:projectId/columns/reorder` | `{ columns }` | Refetch |
| `ColumnDeleted` | `DELETE /api/columns/:id` | `{ columnId }` | Refetch (tasks may have been moved or cascaded) |
| `MemberJoined` | `POST /api/invitations/accept` | `{ member }` | Refetch |
| `MemberRemoved` | `DELETE /api/projects/:projectId/members/:userId` | `{ userId }` | Refetch; the removed user leaves the board (see below) |

Endpoints are also mounted without the `/api` prefix. They are documented with the optional `X-Socket-ID` / `X-Correlation-ID` headers in `backend/docs/swaggerApi.yaml`.

`applyBoardEvent(project, frame)` rules:

- It is pure and returns a new project object, the same reference when nothing changes, or `null` meaning "refetch".
- Frames for another `projectId` are ignored.
- Task deltas are idempotent: applying the same event twice gives the same state, and deleting an unknown task is a no-op.
- A task event whose target column is unknown locally, or whose payload lacks `task.id` / `task.column_id`, returns `null` (refetch).

The emitter still refetches after its own non-move mutations (create, update, delete, columns, members). Only the task move is optimistic.

---

## Originator exclusion

The client sends `X-Socket-ID: <socketId>` on each REST call. The API copies it into the envelope, and `broadcastToBoardRoom` skips the socket with that id when it is connected in the target room. The emitter therefore never receives an echo of its own change and relies on its HTTP response instead.

If the header is missing, blank, or refers to a socket that is not in the room, the frame is sent to **everyone** in the room (the reducer is idempotent, so a duplicate is harmless). Other tabs of the same user have their own `socketId` and do receive the frame.

---

## MemberRemoved eviction

When the owner removes a member:

1. The frame is broadcast to the room like any other event (originator excluded).
2. `rooms.evictUser(projectId, userId)` removes **every** socket of the removed user from the room.
3. Evicted sockets that did not already receive the frame in step 1 are sent it now, so the removed user always learns about the removal.

After that, the removed user receives no further frames for this project, and a new `subscribe` to it is answered with `FORBIDDEN`.

In the browser (`frontend/static/js/projects-board.js`), if `payload.userId` is the current user, the board closes the members modal, clears the selected project, reloads the project list, and shows "Vous avez été retiré de ce projet.". Other members refetch the project.

---

## Heartbeat and reconnection

Server side:

- Every 30 seconds the server pings each socket. A socket that did not answer the previous ping with a pong is terminated.

Client side (`createBoardSync` in `frontend/static/js/board-sync.js`):

- One shared connection per page (`window.boardSync`), created lazily when a project is selected.
- On `close` the client reconnects with exponential backoff: 1 s doubling up to 30 s, with jitter (between half and the full delay). The attempt counter resets on each `connected` message.
- After a reconnect it receives a **new `socketId`**, re-sends `subscribe` for the current project, and once `subscribed` arrives it calls `onReconnect(projectId)`. The board then refetches the project, because Redis Pub/Sub has no replay and events emitted while disconnected are lost.
- While disconnected, `socketId` is `null` and `apiFetch` sends no `X-Socket-ID` header.
- An `error` message is passed to `onError` (logged with `console.warn`).
- Changing project calls `unsubscribe` then `subscribe` with the new id.

---

## Optimistic move and rollback

Moving a task (button or drag-and-drop, `handleUpdateTaskStatus` in `frontend/static/js/projects-board.js`):

1. The previous task state is saved and the move is applied locally with `applyBoardEvent` (`TaskMoved`).
2. `PATCH /api/tasks/:id/status` is sent with `X-Socket-ID`.
3. On `2xx`, the local state is kept and updated with the task returned by the API. No refetch.
4. On `4xx` / `5xx` or a network error, the saved task is put back **immediately** in its original column and the error is shown. If the task was not found locally, the project is refetched instead.

Other members receive the `TaskMoved` frame only after the move was persisted. See [Event-Driven_Workflow_Architecture.md](./Event-Driven_Workflow_Architecture.md#optimistic-ui-confirm-or-rollback).

---

## Tests

| File | What it proves |
|---|---|
| `backend/spec/events/deserialize.spec.js` | Board event validation per type, `TaskAssigned` contract, channel mismatch |
| `backend/spec/events/publisher.spec.js` | Envelope shape, channel per type, no throw on Redis error |
| `backend/spec/middleware/eventContext.spec.js` | `X-Socket-ID` / `X-Correlation-ID` extraction and fallbacks |
| `backend/spec/controllers/*.spec.js` | Publish on success, no publish on `4xx` / `5xx` |
| `backend/spec/websocket/server.spec.js` | Real `ws` client: handshake rejections, `FORBIDDEN` for non-members, delivery, originator exclusion, `MemberRemoved` eviction |
| `backend/spec/websocket/handler.spec.js` | Generic frame, broadcast, eviction |
| `backend/spec/websocket/rooms.spec.js` | Room membership and `evictUser` |
| `backend/spec/websocket/broadcast.spec.js` | Fan-out and originator exclusion |
| `backend/spec/websocket/originator.spec.js` | Socket id extraction from events |
| `backend/spec/websocket/subscriber.spec.js` | Own consumer group, all channels, poison events do not stall the loop |
| `backend/spec/websocket/run.spec.js` | Bootstrap order and shutdown |
| `frontend/test/board-sync.test.js` | `applyBoardEvent` deltas, idempotency, refetch cases |

Run:

```bash
npm test --prefix backend
npm test --prefix frontend
```

---

## Related documentation

| Document | Description |
|---|---|
| [Event-Driven_Workflow_Architecture.md](./Event-Driven_Workflow_Architecture.md) | End-to-end command → Redis → consumers |
| [Notifier.md](./Notifier.md) | Independent Redis subscriber (Consumer 2) |
| [TESTING.md](./TESTING.md) | Testing policy |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Contribution guidelines |
