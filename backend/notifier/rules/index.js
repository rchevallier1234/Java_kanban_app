const { EVENT_TYPES } = require('../../events/types');
const { evaluateTaskAssigned } = require('./taskAssigned');

const RULES_BY_EVENT_TYPE = Object.freeze({
    [EVENT_TYPES.TASK_ASSIGNED]: evaluateTaskAssigned,
});

function evaluateAlertEligibility(event) {
    if (!event || typeof event !== 'object' || !event.type) {
        return { eligible: false, reason: 'invalid-event' };
    }

    const rule = RULES_BY_EVENT_TYPE[event.type];
    if (!rule) {
        return { eligible: false, reason: 'no-rule' };
    }

    return rule(event);
}

module.exports = {
    evaluateAlertEligibility,
    RULES_BY_EVENT_TYPE,
    evaluateTaskAssigned,
};
