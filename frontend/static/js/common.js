var API_BASE = window.APP_CONFIG.API_BASE_URL;

function apiFetch(path, options) {
    var requestOptions = options || {};
    var headers = Object.assign({}, requestOptions.headers);
    // TODO: Re-enable X-Socket-ID header when WebSocket support is migrated to the Java backend
    // var socketId = window.boardSync ? window.boardSync.socketId : null;
    //
    // if (socketId) {
    //     headers['X-Socket-ID'] = socketId;
    // }

    return fetch(
        `${API_BASE}${path}`,
        Object.assign({}, requestOptions, {
            headers: headers,
            credentials: 'include',
        }),
    );
}

function getColumnTone(name, index) {
    var normalizedName = (name || '').toLowerCase();

    if (normalizedName.includes('faire') || normalizedName.includes('todo')) {
        return 'todo';
    }

    if (normalizedName.includes('cours') || normalizedName.includes('progress') || normalizedName.includes('doing')) {
        return 'doing';
    }

    if (normalizedName.includes('termin') || normalizedName.includes('done')) {
        return 'done';
    }

    return ['todo', 'doing', 'done'][index % 3];
}