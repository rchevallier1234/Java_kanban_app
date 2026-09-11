var API_BASE = window.APP_CONFIG.API_BASE_URL;

function apiFetch(path, options) {
    var requestOptions = options || {};

    return fetch(
        `${API_BASE}${path}`,
        Object.assign({}, requestOptions, {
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