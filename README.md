# Collaborative Kanban Platform — Java / Spring Boot Migration

A collaborative, event-driven Kanban platform currently undergoing an incremental (**Strangler Fig**) backend migration from a legacy **Node.js / Express + MySQL** stack (`backend/`) to **Java 25 / Spring Boot 4.2 + PostgreSQL 17 + Redis Pub/Sub** (`backend_java/kanban-api/`).

---

## Architecture

```mermaid
flowchart LR
    Browser["Browser (React / Static UI)"] -->|HTTPS :443| Nginx["Nginx Reverse Proxy"]
    Nginx -->|/api/**, /swagger-ui.html| API["kanban-api (Java 25 / Spring Boot 4.2)"]
    API -->|JPA / Flyway| Postgres[("PostgreSQL 17")]
    API -->|After-commit Pub/Sub| Redis[("Redis 7")]
    API -->|OTLP Traces / Metrics / Logs| OTel["OpenTelemetry Collector"]
    OTel --> Prometheus["Prometheus :9090"]
    OTel --> Tempo["Grafana Tempo :3200"]
    OTel --> Loki["Grafana Loki :3100"]
    Prometheus --> Grafana["Grafana :3003"]
    Tempo --> Grafana
    Loki --> Grafana
```

- **HTTP is the single write path**: commands are validated, persisted in PostgreSQL, and published to Redis `domain.events.*` channels **only after transaction commit**.
- **Contract-compatible migration**: the Spring Boot API preserves the REST and Redis event envelope contracts (`type`, `eventId`, `correlationId`, `projectId`, `actorId`, `socketId`, `occurredAt`, `payload`) expected by the frontend and downstream consumers.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Backend API** | Java 25, Spring Boot 4.2, Spring Web MVC, Spring Validation |
| **Security** | Spring Security (stateless JWT `HttpOnly` cookie + Bearer support, `token_version` revocation, `CsrfOriginFilter`, BCrypt) |
| **Persistence** | PostgreSQL 17, Spring Data JPA (`open-in-view: false`, `ddl-auto: validate`), Flyway (`V1`–`V3`) |
| **Messaging** | Redis 7 Pub/Sub (`StringRedisTemplate` + `Lettuce` `REJECT_COMMANDS` when disconnected) |
| **API Docs** | Springdoc OpenAPI 3 (`/v3/api-docs`, `/swagger-ui.html`) |
| **Observability** | Spring Boot OpenTelemetry starter → OTel Collector → Prometheus, Grafana Tempo, Grafana Loki, Grafana |
| **Testing** | JUnit 5, Mockito, MockMvc, Spring Boot Testcontainers (`postgres:17-alpine`, `redis:7-alpine`) |
| **Infra & CI** | Docker Compose, multi-stage non-root `Dockerfile`, Nginx TLS reverse proxy, GitHub Actions |

---

## Key Engineering Highlights

- **Immutable Java `record` DTOs & partial `PATCH` semantics**: uses `JsonNullable` on task updates to distinguish omitted fields from explicit `null` clears, paired with strict unknown-property rejection (`@JsonIgnoreProperties(ignoreUnknown = false)`).
- **RFC 7807 `ProblemDetail` error handling**: centralized `@RestControllerAdvice` ([`GlobalExceptionHandler.java`](./backend_java/kanban-api/src/main/java/com/kanban/kanban_api/exception/GlobalExceptionHandler.java)) translating validation, malformed JSON, uniqueness conflicts, and domain exceptions into consistent JSON error responses.
- **Post-commit domain event publishing**: [`EventPublisher.java`](./backend_java/kanban-api/src/main/java/com/kanban/kanban_api/event/EventPublisher.java) registers a `TransactionSynchronization.afterCommit()` hook and dispatches Redis messages asynchronously on a bounded `ThreadPoolExecutor`, propagating sanitized `X-Socket-ID` and `X-Correlation-ID` headers without failing HTTP requests if Redis is unavailable.
- **Stateless auth with instant revocation**: JWTs stored in `HttpOnly`, `SameSite=Lax` cookies include a `token_version` claim checked against PostgreSQL, invalidating tokens immediately on logout, password change, or account deletion.
- **Production-oriented container build**: multi-stage [`Dockerfile`](./backend_java/kanban-api/Dockerfile) running as a non-root `app` user with `/actuator/health` healthcheck (with Redis health indicator disabled so Redis outages do not fail liveness).

---

## Migration Status & Roadmap

| Capability | Status | Location |
|---|---|---|
| **Auth & JWT Revocation** (`/api/auth/**`: register, login, logout, me) | ✅ Live in Java | `backend_java/kanban-api` |
| **Profile & GDPR Export** (`/api/profile/**`: read, update, password, export, delete) | ✅ Live in Java | `backend_java/kanban-api` |
| **Projects** (`/api/projects/**`: create, list, details with priority & due-date filters) | ✅ Live in Java | `backend_java/kanban-api` |
| **Columns** (`POST`, `PATCH`, reorder, `DELETE` with task move or cascade) | ✅ Live in Java | `backend_java/kanban-api` |
| **Tasks** (create, partial `PATCH`, move status, delete, assignee membership checks) | ✅ Live in Java | `backend_java/kanban-api` |
| **Redis Pub/Sub Events** (`Task*`, `Column*` after-commit domain events) | ✅ Live in Java | `backend_java/kanban-api` |
| **Database Migrations** (PostgreSQL `V1`–`V3` schema + UUIDv7 IDs) | ✅ Live in Java (Flyway) | `backend_java/kanban-api` |
| **OpenAPI & Testcontainers Integration Suite** | ✅ Live in Java | `backend_java/kanban-api` |
| **Project Invitations (SMTP) & Member Management** | ⏳ Legacy (to migrate) | `backend/` |
| **In-App Notifications Inbox** | ⏳ Legacy (to migrate) | `backend/` |
| **WebSocket Gateway Consumer** (`/ws` board sync) | ⏳ Legacy (to migrate) | `backend/websocket/` |
| **Notifier Event Consumer** (`TaskAssigned` rules) | ⏳ Legacy (to migrate) | `backend/notifier/` |

> Note: `backend/` is kept in the repository strictly as the reference contract for the remaining unmigrated modules.

---

## Quick Start

### Prerequisites

- Docker & Docker Compose
- *(Optional, for running tests locally outside Docker)* JDK 25 and Node.js 20+

### Start the full stack

1. Create your environment file from the template:
   ```bash
   cp .env.example .env
   ```
2. Build and start the services:
   ```bash
   docker compose up --build
   ```

### Service Endpoints

| Service | URL | Notes |
|---|---|---|
| **Application (HTTPS)** | `https://localhost` | Self-signed cert auto-bootstrapped for `localhost`; HTTP `:80` redirects to HTTPS |
| **Swagger UI** | `https://localhost/swagger-ui.html` | Enabled when `SPRINGDOC_ENABLED=true` (set in `.env.example`) |
| **OpenAPI Spec** | `https://localhost/v3/api-docs` | Enabled when `SPRINGDOC_ENABLED=true` |
| **Grafana** | `http://localhost:3003` | Pre-provisioned Prometheus, Tempo, and Loki datasources + observability dashboard |
| **Prometheus** | `http://localhost:9090` | Scrapes metrics exported via the OpenTelemetry Collector |

---

## Running Tests

### Java Backend (Unit + Testcontainers Integration)

Requires a running Docker daemon for PostgreSQL (`postgres:17-alpine`) and Redis (`redis:7-alpine`) Testcontainers:

```bash
cd backend_java/kanban-api
./mvnw test -B
```

### Frontend Tests

```bash
npm test --prefix frontend
```

---

## Project Structure

```text
.
├── backend_java/kanban-api/   # Active Java 25 / Spring Boot 4.2 backend (Flyway, Security, JPA, Redis, OTel)
├── backend/                   # Legacy Node.js / Express backend (reference contract for pending modules)
├── frontend/                  # Nginx reverse proxy & static React/Bootstrap frontend
├── observability/             # OTel Collector, Prometheus, Tempo, Loki, and Grafana provisioning configs
├── documentation/             # Architecture docs, ADRs, testing & contribution guidelines
├── docker-compose.yml         # Full local stack (Nginx, Spring Boot API, PostgreSQL, Redis, OTel/LGTM)
└── .github/workflows/ci.yml   # GitHub Actions CI (backend-test, frontend-lint, frontend-test, frontend-security)
```

---

## Documentation

- [Event-Driven Workflow Architecture](./documentation/Event-Driven_Workflow_Architecture.md) — Command → Redis Pub/Sub → consumers contract
- [WebSocket Handler Specification](./documentation/WebSocket.md) — Real-time board sync consumer contract
- [Notifier Specification](./documentation/Notifier.md) — `TaskAssigned` consumer contract
- [Architecture Decision Records (ADRs)](./documentation/adr/) — Telemetry, Redis, observability, and accessibility decisions
- [Contributing Guidelines](./documentation/CONTRIBUTING.md) — Conventional Commit format used in this repository
