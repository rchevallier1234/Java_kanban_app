const { handleNotifierEvent } = require('../../notifier/handler');
const { CONSUMER_GROUPS } = require('../../events/channels');

describe('handleNotifierEvent', () => {
    let logger;

    beforeEach(() => {
        logger = {
            info: jest.fn(),
            error: jest.fn(),
        };
    });

    test('logs event type, taskId and correlation id', () => {
        const result = handleNotifierEvent(
            {
                type: 'TaskAssigned',
                taskId: 'task-1',
                correlationId: 'corr-1',
            },
            { logger },
        );

        expect(logger.info).toHaveBeenCalledWith(
            '[notifier:notifier] event=TaskAssigned taskId=task-1 correlationId=corr-1',
        );
        expect(result).toEqual({
            handled: true,
            consumerGroup: CONSUMER_GROUPS.NOTIFIER,
            type: 'TaskAssigned',
            taskId: 'task-1',
            correlationId: 'corr-1',
        });
    });

    test('uses the provided consumer group in the log line', () => {
        handleNotifierEvent(
            { type: 'TaskAssigned', taskId: 'task-2', correlationId: 'corr-2' },
            { logger, consumerGroup: 'notifier-worker-a' },
        );

        expect(logger.info).toHaveBeenCalledWith(
            '[notifier:notifier-worker-a] event=TaskAssigned taskId=task-2 correlationId=corr-2',
        );
    });

    test('rejects a missing event', () => {
        expect(() => handleNotifierEvent(null, { logger })).toThrow('Event is required');
        expect(() => handleNotifierEvent(undefined, { logger })).toThrow('Event is required');
    });

    test('rejects an event without a type', () => {
        expect(() => handleNotifierEvent({ taskId: 'task-1' }, { logger }))
            .toThrow('Event type is required');
    });

    test('defaults to console.info when no logger is provided', () => {
        const spy = jest.spyOn(console, 'info').mockImplementation(() => {});

        try {
            handleNotifierEvent({
                type: 'TaskAssigned',
                taskId: 'task-9',
                correlationId: 'corr-9',
            });
            expect(spy).toHaveBeenCalledWith(
                '[notifier:notifier] event=TaskAssigned taskId=task-9 correlationId=corr-9',
            );
        } finally {
            spy.mockRestore();
        }
    });
});
