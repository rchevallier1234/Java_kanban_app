# ADR : Selection of Redis Pub/Sub as the Internal Event Transport Bus

* **Status**: Proposed
* **Date**: 2026-09-14

## Context
Our collaborative Kanban architecture separates mutation intent (HTTP REST, persisted in MySQL as the single source of truth) from live notifications sent to other clients via WebSockets. 

Because backend REST API instances and WebSocket nodes scale horizontally and independently, an event produced on one REST container must reach connected clients on any WebSocket container. We need an internal event bus to fan out domain events from the REST API to all WebSocket nodes without coupling HTTP requests to WebSocket delivery.

## Options Considered

### Option 1: Redis Pub/Sub
* **Pros**: Sub-millisecond latency; purely in-memory ("megaphone"); minimal infrastructure footprint since Redis is already deployed; trivial pub/sub API.
* **Cons**: "Fire-and-forget" delivery (at-most-once); no persistence, message replay, or consumer groups.
* **Verdict**: **Accepted**. Client reconnections fetch fresh state from MySQL via REST, making transport-level replay redundant.

### Option 2: Redis Streams
* **Pros**: Persistent event log, message ordering guarantees, consumer groups, and replay capability.
* **Cons**: Unnecessary storage/memory growth; requires active offset tracking, trimming/retention policies, and consumer ack logic for transient broadcast notifications.
* **Verdict**: **Rejected**. Overkill for ephemeral WebSocket fan-out where MySQL is already the single source of truth.

### Option 3: Dedicated AMQP Broker (RabbitMQ / Apache Kafka)
* **Pros**: Robust routing, high delivery guarantees (at-least-once), advanced queue monitoring.
* **Cons**: Significant infrastructure operational complexity; heavy resource overhead for a simple multi-node pub/sub broadcast.
* **Verdict**: **Rejected**. Introduces unnecessary operational complexity.

### Option 4: Database Notifications (MySQL Polling or DB Triggers)
* **Pros**: Zero additional infrastructure components.
* **Cons**: Creates severe write/read contention on MySQL; polling introduces high latency and wastes CPU cycles.
* **Verdict**: **Rejected**. Unsuitable for live, real-time collaboration.

## Decision
We choose **Redis Pub/Sub** as the internal transport bus. The REST API executes `PUBLISH` only after a successful MySQL write, and WebSocket instances `SUBSCRIBE` to relay frames to connected browser rooms. Redis remains strictly internal and never interfaces directly with client browsers.

## Consequences

### Positive
* Sub-millisecond fan-out between distributed backend instances.
* Zero storage overhead or disk I/O on the message bus.
* Complete decoupling of the REST API instances from the WebSocket delivery fleet.

### Negative
* **At-most-once delivery**: If a WebSocket container restarts or disconnects during a `PUBLISH`, that instance misses the broadcast.
* **Mitigation**: Disconnected or desynchronized clients must re-fetch full board state via the authoritative REST API upon reconnecting, not via message replay.