fetch(
    `${window.APP_CONFIG.API_BASE_URL}/auth/me`,
    {
        credentials: 'include',
    },
)
    .then(response => {
        if (!response.ok) {
            window.location.replace('/signup-atelier.html');
        }
    })
    .catch(() => {
        window.location.replace('/signup-atelier.html');
    });