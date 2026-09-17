const { handleNotifierEvent } = require('../../notifier/handler');
const { CONSUMER_GROUPS } = require('../../events/channels');

function eligibleAssignment(overrides = {}) {
    return {
        type: 'TaskAssigned',
        taskId: 'task-1',
        correlationId: 'corr-1',
        assigneeId: 'user-2',
        assignedBy: 'user-1',
        previousAssigneeId: 'user-3',
        ...overrides,
    };
}

describe('handleNotifierEvent', () => {
    let logger;

    beforeEach(() => {
        logger = {
            info: jest.fn(),
            error: jest.fn(),
        };
    });

    test('logs event type, taskId and correlation id when the assignment is eligible', () => {
        const result = handleNotifierEvent(eligibleAssignment(), { logger });

        expect(logger.info).toHaveBeenCalledWith(
            '[notifier:notifier] event=TaskAssigned taskId=task-1 assigneeId=user-2 assignedBy=user-1 correlationId=corr-1',
        );
        expect(result).toEqual({
            handled: true,
            alerted: true,
            reason: 'new-assignee',
            consumerGroup: CONSUMER_GROUPS.NOTIFIER,
            type: 'TaskAssigned',
            taskId: 'task-1',
            correlationId: 'corr-1',
        });
    });

    test('stores a notification in the assignee inbox when eligible', () => {
        const inbox = jest.fn().mockResolvedValue(undefined);

        handleNotifierEvent(eligibleAssignment({ payload: { task: { id: 'task-1', title: 'Écrire la doc' } } }), { logger, inbox });

        expect(inbox).toHaveBeenCalledWith('user-2', expect.objectContaining({
            id: 'corr-1',
            taskId: 'task-1',
            taskTitle: 'Écrire la doc',
            assignedBy: 'user-1',
        }));
    });

    test('does not store a notification for ineligible events', () => {
        const inbox = jest.fn();

        handleNotifierEvent(eligibleAssignment({ assigneeId: 'user-1' }), { logger, inbox });

        expect(inbox).not.toHaveBeenCalled();
    });

    test('uses the provided consumer group in the log line', () => {
        handleNotifierEvent(
            eligibleAssignment({ taskId: 'task-2', correlationId: 'corr-2' }),
            { logger, consumerGroup: 'notifier-worker-a' },
        );

        expect(logger.info).toHaveBeenCalledWith(
            '[notifier:notifier-worker-a] event=TaskAssigned taskId=task-2 assigneeId=user-2 assignedBy=user-1 correlationId=corr-2',
        );
    });

    test('does not alert on TaskAssigned no-ops', () => {
        const result = handleNotifierEvent(
            eligibleAssignment({ assigneeId: null }),
            { logger },
        );

        expect(logger.info).not.toHaveBeenCalled();
        expect(result).toMatchObject({
            handled: true,
            alerted: false,
            reason: 'unassignment',
        });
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
            handleNotifierEvent(eligibleAssignment({
                taskId: 'task-9',
                correlationId: 'corr-9',
            }));
            expect(spy).toHaveBeenCalledWith(
                '[notifier:notifier] event=TaskAssigned taskId=task-9 assigneeId=user-2 assignedBy=user-1 correlationId=corr-9',
            );
        } finally {
            spy.mockRestore();
        }
    });
});
