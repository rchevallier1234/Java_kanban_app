const fs = require('node:fs');
const path = require('node:path');

require('dotenv').config({
    path: path.join(__dirname, '..', '.env'),
});

const db = require('./db');
const app = require('./app');
const logger = require('./logger');
const tracer = require('./tracer');
const { closePublisher } = require('./events/publisher');

const port = Number(process.env.PORT || 3000);

async function startServer() {
    try {
        await db.init();

        app.listen(port, () => {
            logger.info(`Server listening on port ${port}`, { port });
            logger.info('API documentation available', {
                url: `http://localhost:${port}/api-docs`,
            });
        });
    } catch (error) {
        logger.error('Failed to start server', { error });
        process.exit(1);
    }
}

async function gracefulShutdown() {
    await closePublisher();

    try {
        await db.teardown();
    } catch (error) {
        logger.error('Failed to close database', { error });
    }

    try {
        await tracer.shutdown();
    } catch (error) {
        logger.error('Failed to flush telemetry', { error });
    } finally {
        process.exit(0);
    }
}

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
process.on('SIGUSR2', gracefulShutdown);

startServer();