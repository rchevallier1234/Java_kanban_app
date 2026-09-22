# ADR : Selection of Grafana as the Unified Visualization Interface

* **Status**: Proposed
* **Date**: 2026-09-14

## Context
Having distinct engines for metrics (Prometheus), logs (Loki), and traces (Tempo) creates operational friction if operators must inspect each data source through separate dashboards and web consoles.

We need a unified visualization and exploration interface that correlates all three telemetry signals in a single user experience.

## Options Considered

### Option 1: Grafana
* **Pros**: De facto standard for multi-source visualization; natively supports Prometheus, Loki, and Tempo; enables cross-source links (e.g., clicking a metric spike opens the relevant Loki logs, which links to a Tempo trace); rich dashboarding and alerting engine.
* **Cons**: Requires manual data source and dashboard configuration (or provisioning files) on startup.
* **Verdict**: **Accepted**. Serves as the central integration layer that unites our chosen telemetry stack.

### Option 2: OpenSearch Dashboards (Kibana)
* **Pros**: Strong data discovery interface for indexed log data.
* **Cons**: Poor support for Prometheus metrics and PromQL; cannot natively interact with Tempo trace data; focuses almost exclusively on OpenSearch-compatible backends.
* **Verdict**: **Rejected**. Unsuitable as a single pane of glass for our multi-engine architecture.

### Option 3: Isolated Native UIs (Prometheus Web UI + Tempo UI + Command-line Logs)
* **Pros**: No central dashboard service to maintain.
* **Cons**: Fragmented incident triage; engineers must copy and paste timestamps, trace IDs, and hostnames manually across multiple browser tabs.
* **Verdict**: **Rejected**. Severe operational inefficiency during production triage.

## Decision
We choose **Grafana** as the single visualization interface for our observability platform. Grafana is configured with Prometheus, Loki, and Tempo as provisioned data sources, establishing an integrated "LGTM" workflow.

## Consequences

### Positive
* Single pane of glass: metrics, traces, and logs are accessible within the same platform.
* Fast incident investigation: operators can correlate metric anomalies with log outputs and follow trace IDs down to the root-cause function call with single clicks.
* Dashboards can be defined as code and provisioned automatically on container startup.

### Negative
* Grafana becomes a critical dependency for human operational visibility.
* **Mitigation**: Grafana is stateless when backed by a configuration volume or provisioning scripts; instances can be destroyed and recreated instantaneously via Compose without losing telemetry history.
