module.exports = {
    name: '003_add_task_priority_deadline_assignee',

    async up(db) {
        await db.execute(`
            ALTER TABLE tasks
            ADD COLUMN priority ENUM('LOW', 'MEDIUM', 'HIGH', 'URGENT') NOT NULL DEFAULT 'MEDIUM',
            ADD COLUMN due_date TIMESTAMP NULL DEFAULT NULL,
            ADD COLUMN assigned_to VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL,
            ADD CONSTRAINT fk_tasks_assigned_to FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL;
        `);
    },

    async down(db) {
        await db.execute(`
            ALTER TABLE tasks
            DROP FOREIGN KEY fk_tasks_assigned_to,
            DROP COLUMN assigned_to,
            DROP COLUMN due_date,
            DROP COLUMN priority;
        `);
    },
};
