'use strict';

const { NodeSDK } = require('@opentelemetry/sdk-node');
const {
    getNodeAutoInstrumentations,
} = require('@opentelemetry/auto-instrumentations-node');
const {
    OTLPTraceExporter,
} = require('@opentelemetry/exporter-trace-otlp-http');
const {
    OTLPMetricExporter,
} = require('@opentelemetry/exporter-metrics-otlp-http');
const {
    PeriodicExportingMetricReader,
} = require('@opentelemetry/sdk-metrics');
const {
    OTLPLogExporter,
} = require('@opentelemetry/exporter-logs-otlp-http');
const {
    BatchLogRecordProcessor,
} = require('@opentelemetry/sdk-logs');

process.env.OTEL_SERVICE_NAME =
    process.env.OTEL_SERVICE_NAME || 'backend';

const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter(),
    metricReaders: [
        new PeriodicExportingMetricReader({
            exporter: new OTLPMetricExporter(),
            exportIntervalMillis: 10000,
        }),
    ],
    logRecordProcessors: [
        new BatchLogRecordProcessor({
            exporter: new OTLPLogExporter(),
            scheduledDelayMillis: 500,
        }),
    ],
    instrumentations: [
        getNodeAutoInstrumentations({
            '@opentelemetry/instrumentation-fs': { enabled: false },
            '@opentelemetry/instrumentation-dns': { enabled: false },
            '@opentelemetry/instrumentation-net': { enabled: false },
            '@opentelemetry/instrumentation-http': { enabled: true },
            '@opentelemetry/instrumentation-express': { enabled: true },
            '@opentelemetry/instrumentation-mysql': { enabled: true },
            '@opentelemetry/instrumentation-mysql2': { enabled: true },
            '@opentelemetry/instrumentation-redis': { enabled: true },
            '@opentelemetry/instrumentation-ioredis': { enabled: true },
            '@opentelemetry/instrumentation-runtime-node': { enabled: true },
        }),
    ],
});

sdk.start();

async function shutdown() {
    await sdk.shutdown();
}

module.exports = { shutdown };
