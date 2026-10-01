var NOTIFICATION_POLL_INTERVAL_MS = 5000;
var NOTIFICATION_DISPLAY_MS = 8000;

function NotificationToasts() {
    var toastsState = React.useState([]);
    var toasts = toastsState[0];
    var setToasts = toastsState[1];

    function dismiss(id) {
        setToasts(function (current) {
            return current.filter(function (toast) { return toast.id !== id; });
        });
    }

    React.useEffect(function () {
        var cancelled = false;

        function poll() {
            apiFetch('/notifications')
                .then(function (response) {
                    return response.ok ? response.json() : [];
                })
                .then(function (notifications) {
                    if (cancelled || !Array.isArray(notifications) || notifications.length === 0) {
                        return;
                    }
                    setToasts(function (current) { return current.concat(notifications); });
                    notifications.forEach(function (notification) {
                        setTimeout(function () { dismiss(notification.id); }, NOTIFICATION_DISPLAY_MS);
                    });
                })
                .catch(function (error) {
                    console.error('Unable to fetch notifications:', error);
                });
        }

        poll();
        var interval = setInterval(poll, NOTIFICATION_POLL_INTERVAL_MS);
        return function () {
            cancelled = true;
            clearInterval(interval);
        };
    }, []);

    if (toasts.length === 0) {
        return null;
    }

    return (
        <div className="notification-stack" aria-live="polite">
            {toasts.map(function (toast) {
                return (
                    <div key={toast.id} className="notification-toast" role="status">
                        <i className="fas fa-bell notification-toast-icon"></i>
                        <div className="notification-toast-body">
                            <strong>Nouvelle tâche assignée</strong>
                            <div>{toast.taskTitle || 'Une tâche vous a été assignée'}</div>
                        </div>
                        <button
                            type="button"
                            className="notification-toast-close"
                            aria-label="Fermer"
                            onClick={function () { dismiss(toast.id); }}
                        >
                            &times;
                        </button>
                    </div>
                );
            })}
        </div>
    );
}
