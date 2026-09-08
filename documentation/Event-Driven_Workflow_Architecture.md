# Event-Driven Workflow Architecture

This document defines the **Event-Driven Workflow Architecture**: how a user action travels from the originating browser to every other collaborator in real time, without coupling HTTP commands to WebSocket delivery.

The global flow is built around **four distinct links**, from user intent to the live repercussion on other clients.

---

## Table of Contents

- [Overview](#overview)
- [The Four Links](#the-four-links)
- [End-to-End Sequence](#end-to-end-sequence)
- [Optimistic UI: confirm or rollback](#optimistic-ui-confirm-or-rollback)
- [Responsibility Split](#responsibility-split)
  - [Client UI (Browser)](#1-client-ui-browser)
  - [Backend REST API (Producer)](#2-backend-rest-api-producer)
  - [Redis (Internal Pub/Sub Transport)](#3-redis-internal-pubsub-transport)
  - [WebSocket Handler (Consumer)](#4-websocket-handler--backend-library-consumer)
- [Key Invariants](#key-invariants)
- [Related Documentation](#related-documentation)

---

## Overview

A collaborative board update is **not** a single hop from browser to browser. It is a command that is validated and persisted, then turned into an event that is fanned out over an internal bus, then pushed as WebSocket frames to the other connected clients.

That split is intentional:

| Concern | Channel | Role |
|---|---|---|
| Intent / mutation | HTTP REST | Authoritative write |
| Internal broadcast | Redis Pub/Sub | Fan-out between backend instances |
| Live UI update | WebSocket | Push to other browsers |

The originating client never waits for its own event to come back over WebSocket. It applies an **Optimistic UI** update locally. An HTTP **`200 OK`** confirms that mutation. An HTTP **`4xx` or `5xx`** (business rule violated, conflict, or server error) **does not**: the client must **roll back immediately**. Other users only learn about a change through the event path, and only after a successful persist.

---

## The Four Links

| # | Link | Component | What it does |
|---|---|---|---|
| 1 | **Command** | Browser A → REST API | User intent is sent as a standard HTTP request |
| 2 | **Authority & persistence** | REST API → MySQL | Business rules are enforced; the new state is written |
| 3 | **Event** | REST API → Redis | The validated command is published as a domain event |
| 4 | **Live repercussion** | Redis → WebSocket servers → Browser B | Subscribed servers push the change to other clients on the board |

Redis never talks to browsers. WebSocket servers never own business validation. The REST API never pushes frames to clients. Each link has one job.

---

## End-to-End Sequence

Example: user A moves task `1` on a shared board. User B is connected to the same board.

```
[Browser A (Emitter)]
    │
    │  1. COMMAND : HTTP POST /tasks/1/move  (with X-Socket-ID)
    ▼
[Backend REST API]
    │
    ├─►  2. Business validation & persistence (MySQL)
    │
    ▼    3. EVENT : TaskMoved published via Redis protocol (PUBLISH)
[Redis Pub/Sub]
    │
    │  4. Instant internal relay to subscribed servers (SUBSCRIBE)
    ▼
[WebSocket Server / Library]  (e.g. Socket.io, ws, FastAPI)
    │
    │  5. Send WebSocket frames  (excluding A's Socket-ID)
    ▼
[Browser B (Other user connected to the board)]
```

### Step by step

1. **Command** — Browser A sends `POST /tasks/1/move` over HTTP. The request carries an `X-Socket-ID` header so the pipeline can later exclude this client from the live broadcast.
2. **Validation & persistence** — The REST API authenticates the user, checks board constraints, and writes the new state (or the event) to MySQL. This is the source of truth.
3. **Publish** — Once the write succeeds, the API converts the command into a domain event (`TaskMoved`) and `PUBLISH`es it on Redis.
4. **Subscribe** — Every WebSocket-capable backend instance that is `SUBSCRIBE`d to the relevant Redis channel receives the message immediately, including instances that did not handle the original HTTP request.
5. **Push** — The WebSocket layer turns the Redis payload into a standard WebSocket frame and sends it to clients in the board's **room**, **excluding** the socket that matches `X-Socket-ID`. Browser B updates in real time. Browser A already did, via Optimistic UI.

The HTTP response goes back to Browser A independently of step 5. **`200 OK`** confirms the optimistic local update; it is not the delivery mechanism for other users. **`4xx` / `5xx`** abort the pipeline at step 2: nothing is persisted, nothing is published, and Browser A must roll back (see below).

---

## Optimistic UI: confirm or rollback

The emitter applies the move **before** the HTTP round-trip. The HTTP status then decides whether that local mutation stands.

| HTTP status | Meaning | Client obligation |
|---|---|---|
| **`2xx` (`200 OK`)** | Command accepted, state persisted | Keep the optimistic mutation. Do not wait for a self-echoed WebSocket event. |
| **`4xx`** | Business rule violated, conflict, or other client error (e.g. forbidden move, stale version) | **Immediately cancel the local mutation (rollback).** Put the card back at its **original position**. Notify the user. |
| **`5xx`** | Server error | **Same rollback.** The local mutation is not authoritative. Restore the card to its original position and notify the user. |

This rollback is **mandatory and immediate**. The client must not leave the card on the optimistic target while retrying, waiting, or hoping a later WebSocket event will correct it. No event is published on `4xx`/`5xx`, so no other collaborator ever sees the rejected move.

---

## Responsibility Split

### 1. Client UI (Browser)

- Displays the change **immediately in local state** (Optimistic UI). The user does not wait for the round-trip to other clients.
- Emits the mutation as a **standard HTTP command** (not as a WebSocket write). Example: `POST /tasks/1/move`.
- Attaches its current socket identifier (`X-Socket-ID`) so it can be filtered out of the subsequent broadcast.
- Keeps a **WebSocket connection open on the board channel** to listen for modifications made by others.
- **On `4xx` or `5xx`**: immediately **roll back** the optimistic mutation, **restore the card to its original position**, and **notify the user**. This applies to a violated business rule, a conflict, and a server error alike. Do not leave the card on the rejected target.

The client is optimistic on its own actions, rolls back on any failed command, and is reactive on everyone else's.

### 2. Backend REST API (Producer)

- Holds **business authority**: validates the action, authentication, and board constraints.
- Writes the resulting state or event into the **primary database (MySQL)**.
- Converts the validated command into a domain event (`TaskMoved`) and publishes it to Redis.
- Answers **`200 OK`** to the emitting client, which confirms the optimistic UI.
- On a rejected command, answers **`4xx` or `5xx`** (business rule, conflict, or server error). In that case it **does not persist** and **does not publish**. The client is then required to roll back.

If validation fails, nothing is published. Redis and WebSocket never see an illegal move. The emitter's UI must still be corrected by an explicit local rollback.

### 3. Redis (Internal Pub/Sub Transport)

- Acts as an **in-memory megaphone**: `PUBLISH` in, `SUBSCRIBE` out.
- **Never communicates directly with browsers.**
- Lets **several backend instances** share events without talking to each other (horizontal scale). An HTTP request handled on instance 1 can still reach WebSocket clients attached to instance 2.

Redis is transport, not a domain store and not a client gateway.

### 4. WebSocket Handler / Backend Library (Consumer)

- Listens continuously on the relevant Redis channels.
- Takes the **text message** published by Redis and translates it into a **standard WebSocket frame**.
- Pushes the event **only** to users connected to that board's **room**.
- **Filters out the command emitter** using the `X-Socket-ID` from the original request, so Browser A does not replay its own move.

Typical libraries: Socket.io, `ws`, FastAPI WebSockets. The choice of library does not change the contract: consume Redis, emit frames, exclude the originator.

---

## Key Invariants

1. **HTTP is the only write path.** WebSocket is a notification channel, not a second API.
2. **MySQL is the source of truth.** An event is published only after a successful persist.
3. **Optimistic UI is confirmed only by `200 OK`**, not by a self-echoed WebSocket event.
4. **Any `4xx` or `5xx` forces an immediate rollback**: cancel the local mutation, restore the card to its original position, and notify the user. A rejected command never becomes an event.
5. **The emitter is excluded from the live push** (`X-Socket-ID`), so local state is not overwritten by a duplicate of its own action.
6. **Redis never faces the browser.** It only fans events out between backend processes.
7. **Any subscribed instance can deliver the event.** Scaling WebSocket servers does not require sticky command routing.

---

## Related Documentation

| Document | Description |
|---|---|
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Contribution guidelines |
| [TESTING.md](./TESTING.md) | Testing policy |
| [CI-CD-PIPELINE.md](./CI-CD-PIPELINE.md) | CI/CD pipeline |
