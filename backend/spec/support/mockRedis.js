class MockRedisSubscriber {
    constructor({ isOpen = false } = {}) {
        this.isOpen = isOpen;
        this.listeners = [];
        this.subscribedChannels = [];
        this.connectCalls = 0;
        this.unsubscribeCalls = 0;
        this.quitCalls = 0;
        this.disconnectCalls = 0;
        this.useDisconnect = false;
        this.published = [];
    }

    async connect() {
        this.connectCalls += 1;
        this.isOpen = true;
    }

    async subscribe(channels, listener) {
        const list = Array.isArray(channels) ? channels : [channels];
        this.subscribedChannels.push(...list);
        this.listeners.push(listener);
    }

    async publish(channel, message) {
        this.published.push({ channel, message });
        return this.listeners.length;
    }

    async unsubscribe() {
        this.unsubscribeCalls += 1;
        this.subscribedChannels = [];
        this.listeners = [];
    }

    async quit() {
        this.quitCalls += 1;
        this.isOpen = false;
    }

    async disconnect() {
        this.disconnectCalls += 1;
        this.isOpen = false;
    }

    async emit(channel, message) {
        const deliveries = this.listeners.map((listener) => listener(message, channel));
        await Promise.all(deliveries);
    }
}

module.exports = {
    MockRedisSubscriber,
};
