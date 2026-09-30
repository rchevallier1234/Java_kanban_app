(function (root, factory) {
    var api = factory();

    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }

    if (root) {
        root.BoardSync = api;
    }
})(typeof window !== 'undefined' ? window : null, function () {
    var TASK_UPSERT_TYPES = ['TaskCreated', 'TaskUpdated', 'TaskMoved'];
    var REFETCH_TYPES = [
        'ColumnCreated',
        'ColumnRenamed',
        'ColumnsReordered',
        'ColumnDeleted',
        'MemberJoined',
        'MemberRemoved',
    ];

    var INITIAL_RECONNECT_DELAY_MS = 1000;
    var MAX_RECONNECT_DELAY_MS = 30000;

    function sameId(first, second) {
        return first !== null && first !== undefined && second !== null && second !== undefined &&
            String(first) === String(second);
    }

    function getTaskColumnId(task) {
        return task.column_id !== undefined ? task.column_id : task.columnId;
    }

    function getCreatedAtTime(task) {
        var time = task && task.created_at ? new Date(task.created_at).getTime() : NaN;
        return isNaN(time) ? null : time;
    }

    var insertTaskByCreationDate = function (tasks, task) {
        var createdAt = getCreatedAtTime(task);
        var result = tasks.slice();

        if (createdAt === null) {
            result.push(task);
            return result;
        }

        var index = result.findIndex(function (existing) {
            var existingTime = getCreatedAtTime(existing);
            return existingTime !== null && existingTime > createdAt;
        });

        if (index === -1) {
            result.push(task);
        } else {
            result.splice(index, 0, task);
        }

        return result;
    };

    var findTask = function (project, taskId) {
        var columns = project.columns || [];

        for (var i = 0; i < columns.length; i += 1) {
            var tasks = columns[i].tasks || [];

            for (var j = 0; j < tasks.length; j += 1) {
                if (sameId(tasks[j].id, taskId)) {
                    return tasks[j];
                }
            }
        }

        return null;
    };

    var upsertTask = function (project, incomingTask) {
        var targetColumnId = getTaskColumnId(incomingTask);
        var columns = project.columns || [];
        var targetExists = columns.some(function (column) { return sameId(column.id, targetColumnId); });

        if (!targetExists) {
            return null;
        }

        var existing = findTask(project, incomingTask.id);
        var mergedTask = Object.assign({}, existing || {}, incomingTask);

        var nextColumns = columns.map(function (column) {
            var tasks = column.tasks || [];
            var isTarget = sameId(column.id, targetColumnId);
            var index = tasks.findIndex(function (task) { return sameId(task.id, incomingTask.id); });

            if (isTarget && index !== -1) {
                var replaced = tasks.slice();
                replaced[index] = mergedTask;
                return Object.assign({}, column, { tasks: replaced });
            }

            if (isTarget) {
                return Object.assign({}, column, { tasks: insertTaskByCreationDate(tasks, mergedTask) });
            }

            if (index !== -1) {
                return Object.assign({}, column, {
                    tasks: tasks.filter(function (task) { return !sameId(task.id, incomingTask.id); }),
                });
            }

            return column;
        });

        var next = Object.assign({}, project, { columns: nextColumns });

        if (Array.isArray(project.tasks)) {
            var flatIndex = project.tasks.findIndex(function (task) { return sameId(task.id, incomingTask.id); });

            if (flatIndex === -1) {
                next.tasks = insertTaskByCreationDate(project.tasks, mergedTask);
            } else {
                next.tasks = project.tasks.slice();
                next.tasks[flatIndex] = mergedTask;
            }
        }

        return next;
    };

    var removeTask = function (project, taskId) {
        if (!findTask(project, taskId)) {
            return project;
        }

        var next = Object.assign({}, project, {
            columns: (project.columns || []).map(function (column) {
                var tasks = column.tasks || [];

                if (!tasks.some(function (task) { return sameId(task.id, taskId); })) {
                    return column;
                }

                return Object.assign({}, column, {
                    tasks: tasks.filter(function (task) { return !sameId(task.id, taskId); }),
                });
            }),
        });

        if (Array.isArray(project.tasks)) {
            next.tasks = project.tasks.filter(function (task) { return !sameId(task.id, taskId); });
        }

        return next;
    };

    /**
     * Applies a realtime domain frame to a project details object.
     * Returns the next project (the same reference when nothing changes),
     * or null when the frame cannot be applied locally and a refetch is needed.
     */
    var applyBoardEvent = function (project, frame) {
        if (!project || !frame || typeof frame.type !== 'string') {
            return project || null;
        }

        if (frame.projectId !== undefined && !sameId(frame.projectId, project.id)) {
            return project;
        }

        var payload = frame.payload || {};

        if (TASK_UPSERT_TYPES.indexOf(frame.type) !== -1 || (frame.type === 'TaskAssigned' && payload.task)) {
            if (!payload.task || payload.task.id === undefined || getTaskColumnId(payload.task) === undefined) {
                return null;
            }

            return upsertTask(project, payload.task);
        }

        if (frame.type === 'TaskAssigned') {
            return null;
        }

        if (frame.type === 'TaskDeleted') {
            if (payload.taskId === undefined || payload.taskId === null) {
                return null;
            }

            return removeTask(project, payload.taskId);
        }

        if (REFETCH_TYPES.indexOf(frame.type) !== -1) {
            return null;
        }

        return project;
    };

    var getReconnectDelay = function (attempt) {
        var base = Math.min(MAX_RECONNECT_DELAY_MS, INITIAL_RECONNECT_DELAY_MS * Math.pow(2, attempt));
        return Math.round(base / 2 + Math.random() * (base / 2));
    };

    /**
     * Opens a WebSocket to the realtime server, keeps it alive with backoff
     * reconnection and re-subscribes to the desired project after reconnecting.
     * Pub/Sub has no replay, so onReconnect(projectId) is called once the
     * subscription is restored after a reconnect, so the caller can refetch.
     */
    var createBoardSync = function (options) {
        var config = options || {};
        var WebSocketImpl = config.WebSocket || (typeof WebSocket !== 'undefined' ? WebSocket : null);
        var noop = function () {};
        var onEvent = config.onEvent || noop;
        var onReconnect = config.onReconnect || noop;
        var onError = config.onError || noop;

        var socket = null;
        var socketId = null;
        var desiredProjectId = null;
        var subscribedProjectId = null;
        var hasConnectedOnce = false;
        var resyncPending = false;
        var attempt = 0;
        var reconnectTimer = null;
        var closed = false;

        var isOpen = function () {
            return !!socket && socket.readyState === 1;
        };

        var send = function (message) {
            if (!isOpen()) {
                return false;
            }

            socket.send(JSON.stringify(message));
            return true;
        };

        var finishResync = function (projectId) {
            if (!resyncPending) {
                return;
            }

            resyncPending = false;
            onReconnect(projectId);
        };

        var handleMessage = function (event) {
            var message;

            try {
                message = JSON.parse(event.data);
            } catch (err) {
                return;
            }

            if (!message || typeof message.type !== 'string') {
                return;
            }

            if (message.type === 'connected') {
                socketId = message.socketId || null;
                attempt = 0;
                resyncPending = hasConnectedOnce;
                hasConnectedOnce = true;

                if (desiredProjectId) {
                    send({ type: 'subscribe', projectId: desiredProjectId });
                } else {
                    finishResync(null);
                }
                return;
            }

            if (message.type === 'subscribed') {
                subscribedProjectId = message.projectId;
                finishResync(message.projectId);
                return;
            }

            if (message.type === 'unsubscribed') {
                subscribedProjectId = null;
                return;
            }

            if (message.type === 'error') {
                resyncPending = false;
                onError(message);
                return;
            }

            if (message.projectId !== undefined && sameId(message.projectId, desiredProjectId)) {
                onEvent(message);
            }
        };

        var scheduleReconnect = function () {
            if (closed || reconnectTimer) {
                return;
            }

            var delay = getReconnectDelay(attempt);
            attempt += 1;
            reconnectTimer = setTimeout(function () {
                reconnectTimer = null;
                connect();
            }, delay);
        };

        var connect = function () {
            if (closed || !WebSocketImpl || !config.url) {
                return;
            }

            try {
                socket = new WebSocketImpl(config.url);
            } catch (err) {
                socket = null;
                scheduleReconnect();
                return;
            }

            socket.onmessage = handleMessage;
            socket.onclose = function () {
                socket = null;
                socketId = null;
                subscribedProjectId = null;
                scheduleReconnect();
            };
            socket.onerror = function () {
                if (socket && socket.readyState !== 3) {
                    socket.close();
                }
            };
        };

        var subscribe = function (projectId) {
            desiredProjectId = projectId || null;

            if (!desiredProjectId) {
                return;
            }

            if (socketId) {
                send({ type: 'subscribe', projectId: desiredProjectId });
            }
        };

        var unsubscribe = function () {
            desiredProjectId = null;
            subscribedProjectId = null;

            if (socketId) {
                send({ type: 'unsubscribe' });
            }
        };

        var close = function () {
            closed = true;

            if (reconnectTimer) {
                clearTimeout(reconnectTimer);
                reconnectTimer = null;
            }

            if (socket) {
                socket.close();
                socket = null;
            }

            socketId = null;
            subscribedProjectId = null;
        };

        connect();

        return {
            get socketId() {
                return socketId;
            },
            get projectId() {
                return desiredProjectId;
            },
            subscribe: subscribe,
            unsubscribe: unsubscribe,
            close: close,
        };
    };

    return {
        applyBoardEvent: applyBoardEvent,
        createBoardSync: createBoardSync,
    };
});
