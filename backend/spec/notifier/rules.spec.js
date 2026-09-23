const { EVENT_TYPES } = require('../../events/types');
const {
    evaluateAlertEligibility,
    evaluateTaskAssigned,
    RULES_BY_EVENT_TYPE,
} = require('../../notifier/rules');

function taskAssignedEvent(overrides = {}) {
    return {
        type: EVENT_TYPES.TASK_ASSIGNED,
        taskId: 'task-1',
        correlationId: 'corr-1',
        assigneeId: 'user-2',
        assignedBy: 'user-1',
        previousAssigneeId: 'user-3',
        ...overrides,
    };
}

describe('alert eligibility rules', () => {
    test('registers a TaskAssigned rule so later event types can plug in beside it', () => {
        expect(Object.keys(RULES_BY_EVENT_TYPE)).toEqual([EVENT_TYPES.TASK_ASSIGNED]);
        expect(RULES_BY_EVENT_TYPE[EVENT_TYPES.TASK_ASSIGNED]).toBe(evaluateTaskAssigned);
    });

    test('skips events with no registered rule', () => {
        expect(evaluateAlertEligibility({ type: 'TaskMentioned', taskId: 'task-1' })).toEqual({
            eligible: false,
            reason: 'no-rule',
        });
    });

    test('skips invalid events before looking up a rule', () => {
        expect(evaluateAlertEligibility(null)).toEqual({
            eligible: false,
            reason: 'invalid-event',
        });
        expect(evaluateAlertEligibility('TaskAssigned')).toEqual({
            eligible: false,
            reason: 'invalid-event',
        });
        expect(evaluateAlertEligibility({ taskId: 'task-1' })).toEqual({
            eligible: false,
            reason: 'invalid-event',
        });
    });
});

describe('TaskAssigned alert eligibility', () => {
    test('alerts when a new assignee is not the emitter', () => {
        expect(evaluateAlertEligibility(taskAssignedEvent())).toEqual({
            eligible: true,
            reason: 'new-assignee',
        });
    });

    test('is a no-op on unassignment (assigneeId === null)', () => {
        expect(evaluateAlertEligibility(taskAssignedEvent({ assigneeId: null }))).toEqual({
            eligible: false,
            reason: 'unassignment',
        });
    });

    test('is a no-op when the assignee is unchanged', () => {
        expect(evaluateAlertEligibility(taskAssignedEvent({
            assigneeId: 'user-2',
            previousAssigneeId: 'user-2',
            assignedBy: 'user-1',
        }))).toEqual({
            eligible: false,
            reason: 'unchanged-assignee',
        });
    });

    test('is a no-op on self-assignment', () => {
        expect(evaluateAlertEligibility(taskAssignedEvent({
            assigneeId: 'user-1',
            assignedBy: 'user-1',
            previousAssigneeId: 'user-3',
        }))).toEqual({
            eligible: false,
            reason: 'self-assignment',
        });
    });
});
