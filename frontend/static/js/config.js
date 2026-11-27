window.APP_CONFIG = (() => {
    // TODO: Re-enable WS_URL when WebSocket support is migrated to the Java backend
    // const { protocol, host, port } = window.location;
    // const isLocalDev = port === '3001';
    // const wsScheme = protocol === 'https:' ? 'wss:' : 'ws:';

    return Object.freeze({
        API_BASE_URL: '/api',
        // WS_URL: isLocalDev ? 'ws://localhost:3002/ws' : `${wsScheme}//${host}/ws`,
    });
})();
