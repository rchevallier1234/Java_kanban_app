const { handleWebsocketEvent } = require('../../websocket/handler');
const { CONSUMER_GROUPS } = require('../../events/channels');

function assignedEvent(overrides = {}) {
    return {
        type: 'TaskAssigned',
        taskId: 'task-1',
        correlationId: 'corr-1',
        ...overrides,
    };
}

describe('handleWebsocketEvent', () => {
    let logger;

    beforeEach(() => {
        logger = {
            info: jest.fn(),
            error: jest.fn(),
        };
    });

    test('logs the ingested event type, taskId and correlation id', () => {
        const result = handleWebsocketEvent(assignedEvent(), { logger });

        expect(logger.info).toHaveBeenCalledWith(
            '[websocket:websocket-handler] ingested event=TaskAssigned taskId=task-1 correlationId=corr-1',
        );
        expect(result).toEqual({
            handled: true,
            consumerGroup: CONSUMER_GROUPS.WEBSOCKET_HANDLER,
            type: 'TaskAssigned',
            taskId: 'task-1',
            correlationId: 'corr-1',
        });
    });

    test('uses the provided consumer group in the log line', () => {
        handleWebsocketEvent(
            assignedEvent({ taskId: 'task-2', correlationId: 'corr-2' }),
            { logger, consumerGroup: 'websocket-worker-a' },
        );

        expect(logger.info).toHaveBeenCalledWith(
            '[websocket:websocket-worker-a] ingested event=TaskAssigned taskId=task-2 correlationId=corr-2',
        );
    });

    test('rejects a missing event', () => {
        expect(() => handleWebsocketEvent(null, { logger })).toThrow('Event is required');
        expect(() => handleWebsocketEvent(undefined, { logger })).toThrow('Event is required');
        expect(() => handleWebsocketEvent('nope', { logger })).toThrow('Event is required');
    });

    test('rejects an event without a type', () => {
        expect(() => handleWebsocketEvent({ taskId: 'task-1' }, { logger }))
            .toThrow('Event type is required');
    });

    test('defaults to console.info when no logger is provided', () => {
        const spy = jest.spyOn(console, 'info').mockImplementation(() => {});

        try {
            handleWebsocketEvent(assignedEvent({
                taskId: 'task-9',
                correlationId: 'corr-9',
            }));
            expect(spy).toHaveBeenCalledWith(
                '[websocket:websocket-handler] ingested event=TaskAssigned taskId=task-9 correlationId=corr-9',
            );
        } finally {
            spy.mockRestore();
        }
    });
});
