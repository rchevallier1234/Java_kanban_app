# ADR : Selection of Prometheus for Metric Collection and Alerting

* **Status**: Proposed
* **Date**: 2026-09-14

## Context
We need continuous visibility into infrastructure health, resource utilization (CPU, memory), and application performance indicators (request rates, error ratios, queue latency).

The metrics system must support efficient numeric time-series storage, mathematical aggregation, threshold alerting, and native compatibility with the containerized environment.

## Options Considered

### Option 1: Prometheus
* **Pros**: CNCF graduated standard; highly efficient time-series database (TSDB); expressive query language (PromQL) optimized for aggregations and percentiles; native integration with Grafana.
* **Cons**: Single-node architecture by default; no native built-in long-term archival without additional components (such as Thanos or Mimir).
* **Verdict**: **Accepted**. Standard, reliable engine for short-to-medium-term operational metrics and alerting.

### Option 2: InfluxDB
* **Pros**: High write throughput; supports nanosecond precision; native SQL-like or Flux querying.
* **Cons**: Steeper learning curve; historically volatile open-source vs. commercial feature licensing; smaller community ecosystem compared to Prometheus in container workloads.
* **Verdict**: **Rejected**. PromQL and Prometheus are better integrated into the broader Cloud Native tooling landscape.

### Option 3: Fully Managed SaaS (Datadog / New Relic)
* **Pros**: Zero infrastructure maintenance; turnkey host and container dashboards.
* **Cons**: High recurring operational cost driven by custom metric volume and host count; data leaves local environment boundaries.
* **Verdict**: **Rejected**. Cost-prohibitive and violates self-contained deployment goals.

## Decision
We choose **Prometheus** for metrics storage and evaluation. Prometheus scrapes the local metrics endpoint exposed by the OpenTelemetry Collector at regular intervals and stores time-series data locally in its TSDB.

## Consequences

### Positive
* Robust multidimensional data model based on metric names and key-value label pairs.
* PromQL enables accurate calculation of SLA/SLO metrics, percentiles (p95, p99), and rate calculations.
* Lightweight footprint suitable for local containerized deployment via Docker Compose.

### Negative
* Local TSDB storage is bound to volume limits; does not support infinite horizontal scaling without add-ons.
* **Mitigation**: Configure appropriate retention policies (e.g., 15–30 days) and storage caps for local deployments.
