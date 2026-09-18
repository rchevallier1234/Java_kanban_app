const path = require('node:path');

require('dotenv').config({
    path: path.join(__dirname, '..', '.env'),
});

const { startWebsocketHandler, registerShutdownHandlers } = require('./websocket/run');

async function main() {
    const subscriber = await startWebsocketHandler();
    registerShutdownHandlers(subscriber);
}

main().catch((error) => {
    console.error('WebSocket handler failed to start:', error);
    process.exit(1);
});
