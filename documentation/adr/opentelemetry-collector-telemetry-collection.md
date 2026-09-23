# ADR : Selection of OpenTelemetry Collector as the Unified Telemetry Collection Layer

* **Status**: Proposed
* **Date**: 2026-09-14

## Context
Our application stack produces three distinct telemetry signals: metrics, distributed traces, and application logs. Instrumentation libraries embedded in backend services should not be tightly coupled to specific storage backends or vendors.

Directly wiring applications to specific endpoints (Prometheus scrape endpoints, Tempo trace endpoints, Loki push APIs) creates vendor lock-in, multiplies network egress connections, and requires redeploying application code whenever storage destinations change. We require an intermediate processing and ingestion layer to standardize telemetry transport.

## Options Considered

### Option 1: OpenTelemetry Collector (Contrib)
* **Pros**: Vendor-neutral industry standard (CNCF); accepts OTLP over gRPC/HTTP; natively ingests all three telemetry signals (metrics, logs, traces); provides built-in processors for batching, attribute redaction, and routing.
* **Cons**: Introduces an additional network hop and operational component to maintain.
* **Verdict**: **Accepted**. Provides decoupling between applications and storage backends via the standardized OTLP protocol.

### Option 2: Direct-to-Backend Export (SDK to Prometheus, Tempo, Loki)
* **Pros**: Zero intermediate infrastructure; direct application-to-backend communication.
* **Cons**: Couples code to backend-specific client libraries and protocols; complicates pipeline-wide sampling, rate-limiting, or transformations; increases network connections per application instance.
* **Verdict**: **Rejected**. Inflexible and introduces tight architectural coupling.

### Option 3: Segregated Collectors (Fluent Bit for Logs, Jaeger Agent for Traces, Prometheus Pull)
* **Pros**: Each tool is specialized for its specific telemetry domain.
* **Cons**: Requires managing and running multiple agents per host/container; duplicates memory overhead; lacks unified configuration syntax.
* **Verdict**: **Rejected**. Unnecessary operational overhead compared to a single unified collector.

## Decision
We choose **OpenTelemetry Collector** as the single gateway for all application telemetry. Applications export all traces, logs, and metrics via standard OTLP (`4317` gRPC / `4318` HTTP) to the collector. The collector batches and routes metrics to Prometheus, traces to Tempo, and logs to Loki.

## Consequences

### Positive
* Backend services only require one telemetry library and export destination (`OTEL_EXPORTER_OTLP_ENDPOINT`).
* Centralized management of batching, retries, data masking, and metric/trace filtering outside application containers.
* Switching or adding a backend (e.g., migrating from Loki to an S3 cold archive) requires changing only the collector configuration.

### Negative
* The collector represents an intermediate point of failure in the telemetry ingestion path.
* **Mitigation**: Deploy the collector with resource limits and configure local client batch buffers to absorb transient collector downtime.
