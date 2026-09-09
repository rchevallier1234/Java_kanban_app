import { environment } from '../config/environment.js';

export class ApiError extends Error {
    constructor(message, status, data) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.data = data;
    }
}

export async function apiRequest(path, options = {}) {
    const headers = new Headers(options.headers);

    if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(
        `${environment.apiBaseUrl}${path}`,
        {
            ...options,
            headers,
            credentials: 'include',
        },
    );

    const contentType =
        response.headers.get('content-type') || '';

    const data = contentType.includes('application/json')
        ? await response.json()
        : undefined;

    if (!response.ok) {
        throw new ApiError(
            data?.error || 'An unexpected error occurred',
            response.status,
            data,
        );
    }

    return data;
}