const path = require('node:path');

require('dotenv').config({
    path: path.join(__dirname, '..', '.env'),
});

const { startWebsocketHandler, registerShutdownHandlers } = require('./websocket/run');

async function main() {
    const handler = await startWebsocketHandler();
    registerShutdownHandlers(handler);
    console.info(`WebSocket handler ready on port ${handler.server.port} (consumer group ${handler.consumerGroup})`);
}

main().catch((error) => {
    console.error('WebSocket handler failed to start:', error);
    process.exit(1);
});
