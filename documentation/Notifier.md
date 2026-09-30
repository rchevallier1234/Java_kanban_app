# Notifier Service (Redis Consumer 2)

This document describes the **Notifier**: an independent Redis subscriber that reacts to domain events without participating in HTTP commands or WebSocket board broadcasts.

The Notifier is **Consumer 2**. Consumer 1 is the WebSocket Handler. They share Redis as transport and nothing else.

---

## Table of Contents

- [Why it is independent](#why-it-is-independent)
- [What it does](#what-it-does)
- [Channels](#channels)
- [Typed events](#typed-events)
- [Alert eligibility](#alert-eligibility)
- [Using Redis in code](#using-redis-in-code)
- [Failure isolation](#failure-isolation)
- [How to run](#how-to-run)
- [Tests](#tests)
- [Related documentation](#related-documentation)

---

## Why it is independent

Board live updates must keep working if notification processing crashes, restarts, or is deployed separately.

| Consumer | Process | Consumer group | Responsibility |
|---|---|---|---|
| **1 — WebSocket Handler** | HTTP/WebSocket backend | `websocket-handler` | Push board updates to connected clients |
| **2 — Notifier** | `node notifier.js` | `notifier` | Deserialize domain events and log / notify |

Rules:

1. The Notifier is a **separate OS process** (`backend/notifier.js`), not a module started by `index.js`.
2. It uses its **own Redis connection** and the **`notifier` consumer group**. It must never join `websocket-handler`.
3. Docker Compose runs it as the `notifier` service. A crash or `restart` of `notifier` does not stop `backend` and does not interrupt board broadcasts.
4. It does **not** talk to browsers, does **not** own WebSocket rooms, and does **not** need MySQL for the current logging handler.

---

## What it does

1. Connects to Redis.
2. `SUBSCRIBE`s to domain-event channels. **Today: `domain.events.TaskAssigned` only.** Other channels (`TaskMoved`, `TaskCreated`, …) are defined for later.
3. Deserializes each payload into a typed event (`TaskAssignedEvent`).
4. Applies the **alert eligibility** rule for that event type. Ineligible events are a no-op.
5. When eligible, logs `event type + taskId + correlation id` (stand-in for a later notification).
6. Catches per-event errors so a poison payload cannot stall the subscriber loop.

Current handler output:

```
[notifier:notifier] event=TaskAssigned taskId=<id> correlationId=<id>
```

---

## Channels

Defined in `backend/events/channels.js`.

| Channel | Event type | Notifier subscribed |
|---|---|---|
| `domain.events.TaskAssigned` | `TaskAssigned` | **yes** |
| `domain.events.TaskMoved` | `TaskMoved` | later |
| `domain.events.TaskCreated` | `TaskCreated` | later |
| `domain.events.TaskUpdated` | `TaskUpdated` | later |
| `domain.events.TaskDeleted` | `TaskDeleted` | later |

Producers publish JSON on these channels **after** a successful persist. The Notifier never validates board rules.

---

## Typed events

Payloads are JSON objects. `TaskAssigned` (see `backend/types/events.ts`):

```json
{
  "type": "TaskAssigned",
  "taskId": "task-uuid",
  "correlationId": "request-or-trace-id",
  "assigneeId": "user-uuid",
  "assignedBy": "user-uuid",
  "previousAssigneeId": "user-uuid-or-null",
  "projectId": "project-uuid",
  "occurredAt": "2026-09-17T14:00:00.000Z"
}
```

`type`, `taskId`, and `correlationId` are required. If `type` is omitted, it is inferred from the Redis channel when that channel is `TaskAssigned`. Invalid JSON, missing fields, unknown types, and channel/payload mismatches are rejected and logged; the loop continues.

---

## Alert eligibility

The Notifier does not alert on every domain event. Each type has a small rule in `backend/notifier/rules/`. Unknown types are skipped until a rule is registered next to `TaskAssigned` (mentions, due dates, …).

### TaskAssigned

Alert only when there is a **new assignee who is not the emitter**.

| Case | Condition | Result |
|---|---|---|
| Unassignment | `assigneeId === null` | no-op |
| Unchanged assignee | `assigneeId === previousAssigneeId` | no-op |
| Self-assignment | `assigneeId === assignedBy` | no-op |
| Assigned to someone else | new `assigneeId` different from the emitter | **alert** |

Checks run in that order so overlapping cases (for example unassigning yourself) stay a single no-op reason.

---

## Using Redis in code

Redis access goes through `backend/redis/client.js`. Prefer injecting the client (or a mock) rather than calling `createClient` from `redis` directly.

### 1. Create a client

```js
const { createRedisClient } = require('./redis/client');

// Reads REDIS_HOST / REDIS_PORT (defaults: 127.0.0.1:6379)
const redis = createRedisClient();

// Or override explicitly (useful in tests)
const redis = createRedisClient({
    host: '127.0.0.1',
    port: 6379,
    logger: console,
});

await redis.connect();
```

`createRedisClient` also accepts `createClientFn` so unit tests can inject a fake without a live Redis.

### 2. Publish a domain event (producer / REST API)

Publish **only after** a successful MySQL persist. Use the channel constants from `backend/events/channels.js`.

```js
const { createRedisClient } = require('./redis/client');
const { DOMAIN_EVENT_CHANNELS } = require('./events/channels');

const redis = createRedisClient();
await redis.connect();

const payload = {
    type: 'TaskAssigned',
    taskId: 'task-uuid',
    correlationId: 'request-or-trace-id',
    assigneeId: 'user-uuid',
    assignedBy: 'user-uuid',
    previousAssigneeId: 'previous-user-uuid',
    projectId: 'project-uuid',
    occurredAt: new Date().toISOString(),
};

await redis.publish(
    DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
    JSON.stringify(payload),
);
```

Do not publish from the Notifier. The Notifier is a consumer only.

### 3. Subscribe as the Notifier (Consumer 2)

Preferred path: wire the Redis client into `createNotifierSubscriber` (or call `startNotifier`, which does this for you).

```js
const { createRedisClient } = require('./redis/client');
const { CONSUMER_GROUPS } = require('./events/channels');
const { createNotifierSubscriber } = require('./notifier/subscriber');

const redis = createRedisClient();
const subscriber = createNotifierSubscriber({
    redis,
    consumerGroup: CONSUMER_GROUPS.NOTIFIER, // never websocket-handler
});

await subscriber.start();
// … process runs until shutdown …
await subscriber.stop();
```

Process entrypoint (`backend/notifier.js`) uses the same stack via `startNotifier()`:

```js
const { startNotifier, registerShutdownHandlers } = require('./notifier/run');

const subscriber = await startNotifier();
registerShutdownHandlers(subscriber);
```

### 4. Raw subscribe (low-level)

Only if you need a custom consumer outside the Notifier helpers. You still own deserialize + per-message `try/catch`.

```js
const { createRedisClient } = require('./redis/client');
const { DOMAIN_EVENT_CHANNELS } = require('./events/channels');
const { deserializeDomainEvent } = require('./events/deserialize');

const redis = createRedisClient();
await redis.connect();

await redis.subscribe(
    DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
    async (message, channel) => {
        try {
            const event = deserializeDomainEvent(message, channel);
            console.log(event.type, event.taskId, event.correlationId);
        } catch (error) {
            console.error('poison event:', error.message);
            // keep listening — do not rethrow
        }
    },
);
```

---

## Failure isolation

Each message is processed in its own `try/catch` (`processIncomingMessage`):

- Malformed JSON, unknown types, and handler exceptions are logged.
- The subscriber stays subscribed and handles the next message.
- Process exit/restart of the Notifier does not unsubscribe Consumer 1.

---

## How to run

Environment:

| Variable | Default | Meaning |
|---|---|---|
| `REDIS_HOST` | `127.0.0.1` | Redis host |
| `REDIS_PORT` | `6379` | Redis port |
| `NOTIFIER_CONSUMER_GROUP` | `notifier` | Consumer group identity (must not be `websocket-handler`) |

Local:

```bash
npm run notifier --prefix backend
```

Development (auto-reload):

```bash
npm run dev:notifier --prefix backend
```

Docker (independent service, own restart policy):

```bash
docker compose up notifier
```

The API (`backend` / `npm run dev`) does **not** start this subscriber.

---

## Tests

Jest coverage lives next to the implementation:

| File | What it proves |
|---|---|
| `backend/spec/events/deserialize.spec.js` | Typed deserialize, invalid JSON, missing fields, channel mismatch |
| `backend/spec/notifier/handler.spec.js` | Log line contains type, taskId, correlation id; ineligible events do not alert |
| `backend/spec/notifier/rules.spec.js` | TaskAssigned eligibility: new assignee alerts; self-assignment, unchanged assignee, and unassignment are no-ops |
| `backend/spec/notifier/subscriber.spec.js` | Own consumer group, TaskAssigned-only subscribe, poison events do not stall the loop, no HTTP/WebSocket coupling |
| `backend/spec/notifier/run.spec.js` | Process bootstrap and shutdown |
| `backend/spec/redis/client.spec.js` | Redis connection options |

Run:

```bash
npm test --prefix backend
```

---

## Related documentation

| Document | Description |
|---|---|
| [Event-Driven_Workflow_Architecture.md](./Event-Driven_Workflow_Architecture.md) | End-to-end command → Redis → consumers |
| [WebSocket.md](./WebSocket.md) | WebSocket Handler (Consumer 1) |
| [TESTING.md](./TESTING.md) | Testing policy |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Contribution guidelines |
