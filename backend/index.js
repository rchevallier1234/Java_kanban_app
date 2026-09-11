const fs = require('node:fs');
const path = require('node:path');

require('dotenv').config({
    path: path.join(__dirname, '..', '.env'),
});

const db = require('./db');
const app = require('./app');

const port = Number(process.env.PORT || 3000);

async function startServer() {
    try {
        await db.init();

        app.listen(port, () => {
            console.log(`Server listening on port ${port}`);
            console.log(
                `API documentation available at http://localhost:${port}/api-docs`,
            );
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

async function gracefulShutdown() {
    try {
        await db.teardown();
    } catch (error) {
        console.error('Failed to close database:', error);
    } finally {
        process.exit(0);
    }
}

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
process.on('SIGUSR2', gracefulShutdown);

startServer();