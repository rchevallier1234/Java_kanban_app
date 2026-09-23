# ADR : Selection of Grafana Tempo for Distributed Tracing

* **Status**: Proposed
* **Date**: 2026-09-14

## Context
With asynchronous processing and microservice boundaries, standard linear logs cannot reconstruct the chronological flow of a transaction.

We require a distributed tracing backend to store spans, track propagation across services, identify latency bottlenecks, and debug asynchronous task execution without incurring high indexing costs.

## Options Considered

### Option 1: Grafana Tempo
* **Pros**: Cost-effective trace storage; does not index trace payloads (indexes only trace IDs); natively integrates with Grafana and Loki for trace-to-log drill-downs; accepts OTLP natively.
* **Cons**: Trace discovery by arbitrary tags/attributes relies on streaming search or TraceQL, which is slower than an inverted-index database unless cached.
* **Verdict**: **Accepted**. Ideal balance between operational simplicity, low memory footprint, and tight integration with the rest of the LGTM stack.

### Option 2: Jaeger
* **Pros**: Mature distributed tracing tool with a built-in UI; strong search capabilities.
* **Cons**: Requires an external storage backend (Elasticsearch, OpenSearch, or Cassandra) for production workloads, adding significant resource overhead.
* **Verdict**: **Rejected**. The operational cost and resource footprint of running Elasticsearch/OpenSearch solely for trace storage is excessive.

### Option 3: OpenSearch Trace Analytics
* **Pros**: Full-text indexing and rich search capabilities over every trace tag and attribute.
* **Cons**: Substantial RAM and disk consumption; requires Data Prepper or Logstash to transform OTLP trace payloads into OpenSearch indices.
* **Verdict**: **Rejected**. Introduces redundant architectural layers alongside Grafana and Prometheus.

## Decision
We choose **Grafana Tempo** as our distributed tracing backend. Tempo ingests trace data from the OpenTelemetry Collector via OTLP gRPC and stores trace blocks using simple local disk or object storage.

## Consequences

### Positive
* Minimal resource and memory overhead due to index-free architecture.
* Seamless navigation from logs containing a `trace_id` directly to the corresponding trace graph in Grafana.
* Storage format easily translates to cloud object stores (S3, GCS) for production scaling.

### Negative
* Searching for traces solely by complex span tags without a `trace_id` is slower than in index-heavy backends.
* **Mitigation**: Rely on Loki logs and Prometheus metrics to surface the `trace_id`, then jump directly to Tempo using that ID.
