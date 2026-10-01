const EVENT_TYPES = Object.freeze({
    TASK_ASSIGNED: 'TaskAssigned',
    TASK_CREATED: 'TaskCreated',
    TASK_UPDATED: 'TaskUpdated',
    TASK_MOVED: 'TaskMoved',
    TASK_DELETED: 'TaskDeleted',
    COLUMN_CREATED: 'ColumnCreated',
    COLUMN_RENAMED: 'ColumnRenamed',
    COLUMNS_REORDERED: 'ColumnsReordered',
    COLUMN_DELETED: 'ColumnDeleted',
    MEMBER_JOINED: 'MemberJoined',
    MEMBER_REMOVED: 'MemberRemoved',
});

module.exports = {
    EVENT_TYPES,
};
