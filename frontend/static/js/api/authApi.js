import { apiRequest } from './httpClient.js';

export function login(email, password) {
    return apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
            email,
            password,
        }),
    });
}

export function getCurrentSession() {
    return apiRequest('/auth/me');
}

export function logout() {
    return apiRequest('/auth/logout', {
        method: 'POST',
    });
}