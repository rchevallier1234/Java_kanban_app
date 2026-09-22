function evaluateTaskAssigned(event) {
    if (event.assigneeId == null) {
        return { eligible: false, reason: 'unassignment' };
    }

    if (event.assigneeId === event.previousAssigneeId) {
        return { eligible: false, reason: 'unchanged-assignee' };
    }

    if (event.assigneeId === event.assignedBy) {
        return { eligible: false, reason: 'self-assignment' };
    }

    return { eligible: true, reason: 'new-assignee' };
}

module.exports = {
    evaluateTaskAssigned,
};
