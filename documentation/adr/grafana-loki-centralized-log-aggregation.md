# ADR : Selection of Grafana Loki for Centralized Log Aggregation

* **Status**: Proposed
* **Date**: 2026-09-14

## Context
Application instances, workers, and containers generate unstructured and semi-structured operational logs on `stdout`.

To debug incidents, we need a centralized log aggregation engine that allows querying logs across all containers, correlating them with metrics and traces, and maintaining reasonable disk consumption.

## Options Considered

### Option 1: Grafana Loki
* **Pros**: "Like Prometheus, but for logs"; indexes only metadata labels rather than full text, resulting in tiny index sizes; LogQL shares syntax patterns with PromQL; native trace-to-log linking inside Grafana.
* **Cons**: Full-text searches across massive unstructured datasets must grep raw stream chunks at query time, making wide regex scans computationally intensive.
* **Verdict**: **Accepted**. Delivers efficient, low-overhead logging that natively fits our metrics and tracing ecosystem.

### Option 2: OpenSearch / Elasticsearch
* **Pros**: Inverted indices allow instant full-text searching over millions of log lines; advanced analytical querying capabilities.
* **Cons**: High JVM memory demands; index storage frequently equals or exceeds the size of raw log data; requires complex cluster maintenance and shard management.
* **Verdict**: **Rejected**. Overkill for our current operational scope and too resource-heavy for simple single-command container deployments.

### Option 3: Local File Logging / Docker JSON Driver Only
* **Pros**: Zero additional monitoring infrastructure required.
* **Cons**: Logs are trapped inside isolated container filesystems; destroyed upon container recreation; impossible to query collectively or cross-correlate across services.
* **Verdict**: **Rejected**. Unviable for distributed operational observability.

## Decision
We choose **Grafana Loki** as the centralized log aggregation engine. The OpenTelemetry Collector forwards ingested application logs directly to Loki's push endpoint.

## Consequences

### Positive
* Extremely low storage footprint compared to full-text indexing search engines.
* Consistent operational model: labels applied to logs match labels applied to Prometheus metrics.
* Direct integration with Grafana allows pivoting between log lines and distributed traces using correlation identifiers (`trace_id`).

### Negative
* Unbounded queries without label filtering scan large amounts of raw log data, causing high CPU consumption.
* **Mitigation**: Enforce consistent label standards (`service_name`, `environment`) so developers always filter by labels before grepping message text.
