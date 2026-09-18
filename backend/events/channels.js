const { EVENT_TYPES } = require('./types');

const DOMAIN_EVENT_CHANNELS = Object.freeze({
    TASK_ASSIGNED: 'domain.events.TaskAssigned',
    TASK_MOVED: 'domain.events.TaskMoved',
    TASK_CREATED: 'domain.events.TaskCreated',
    TASK_UPDATED: 'domain.events.TaskUpdated',
    TASK_DELETED: 'domain.events.TaskDeleted',
});

const CHANNEL_EVENT_TYPES = Object.freeze({
    [DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED]: EVENT_TYPES.TASK_ASSIGNED,
});

const NOTIFIER_SUBSCRIBED_CHANNELS = Object.freeze([
    DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
]);

const WEBSOCKET_SUBSCRIBED_CHANNELS = Object.freeze([
    DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
]);

const CONSUMER_GROUPS = Object.freeze({
    WEBSOCKET_HANDLER: 'websocket-handler',
    NOTIFIER: 'notifier',
});

function getEventTypeForChannel(channel) {
    if (!channel) {
        return null;
    }

    return CHANNEL_EVENT_TYPES[channel] || null;
}

module.exports = {
    DOMAIN_EVENT_CHANNELS,
    CHANNEL_EVENT_TYPES,
    NOTIFIER_SUBSCRIBED_CHANNELS,
    WEBSOCKET_SUBSCRIBED_CHANNELS,
    CONSUMER_GROUPS,
    getEventTypeForChannel,
};
