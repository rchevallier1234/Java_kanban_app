const { EVENT_TYPES } = require('./types');

const CHANNEL_PREFIX = 'domain.events.';

function channelForType(type) {
    return `${CHANNEL_PREFIX}${type}`;
}

const DOMAIN_EVENT_CHANNELS = Object.freeze(
    Object.fromEntries(
        Object.entries(EVENT_TYPES).map(([key, type]) => [key, channelForType(type)]),
    ),
);

const CHANNEL_EVENT_TYPES = Object.freeze(
    Object.fromEntries(
        Object.values(EVENT_TYPES).map((type) => [channelForType(type), type]),
    ),
);

const NOTIFIER_SUBSCRIBED_CHANNELS = Object.freeze([
    DOMAIN_EVENT_CHANNELS.TASK_ASSIGNED,
]);

const WEBSOCKET_SUBSCRIBED_CHANNELS = Object.freeze(
    Object.values(DOMAIN_EVENT_CHANNELS),
);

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
    channelForType,
    getEventTypeForChannel,
};
