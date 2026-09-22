const path = require('node:path');

require('dotenv').config({
    path: path.join(__dirname, '..', '.env'),
});

const { startNotifier, registerShutdownHandlers } = require('./notifier/run');

async function main() {
    const subscriber = await startNotifier();
    registerShutdownHandlers(subscriber);
}

main().catch((error) => {
    console.error('Notifier failed to start:', error);
    process.exit(1);
});
