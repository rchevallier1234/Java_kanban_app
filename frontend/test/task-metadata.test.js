const test = require('node:test');
const assert = require('node:assert/strict');

const PRIORITY_CLASSES = {
    LOW: 'task-priority-low',
    MEDIUM: 'task-priority-medium',
    URGENT: 'task-priority-urgent',
};

function getPriorityClass(priority) {
    return PRIORITY_CLASSES[(priority || 'MEDIUM').toUpperCase()] || 'task-priority-medium';
}

function isTaskOverdue(dueDate, completed, now = Date.now()) {
    if (!dueDate || completed) return false;
    const parsedDate = new Date(dueDate);
    return !Number.isNaN(parsedDate.getTime()) && parsedDate.getTime() < now;
}

test('maps each supported priority to its badge styling', () => {
    assert.equal(getPriorityClass('LOW'), 'task-priority-low');
    assert.equal(getPriorityClass('MEDIUM'), 'task-priority-medium');
    assert.equal(getPriorityClass('URGENT'), 'task-priority-urgent');
});

test('marks a non-completed task overdue when its deadline is before now', () => {
    const now = Date.parse('2026-09-18T12:00:00.000Z');
    assert.equal(isTaskOverdue('2026-09-17T12:00:00.000Z', false, now), true);
    assert.equal(isTaskOverdue('2026-09-19T12:00:00.000Z', false, now), false);
});

test('does not mark completed or invalid-date tasks overdue', () => {
    const now = Date.parse('2026-09-18T12:00:00.000Z');
    assert.equal(isTaskOverdue('2026-09-17T12:00:00.000Z', true, now), false);
    assert.equal(isTaskOverdue('not-a-date', false, now), false);
});
