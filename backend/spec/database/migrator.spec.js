const path = require('path');
const { Migrator } = require('../../database/migrator');
const { MockMySQLPool } = require('../support/mockDb');

describe('Database Migrator (MySQL)', () => {
    let db;
    let migrator;

    beforeEach(() => {
        db = new MockMySQLPool();
        migrator = new Migrator(db);
    });

    describe('up()', () => {
        test('applies all pending migrations in order (happy path)', async () => {
            const applied = await migrator.up();
            expect(applied).toEqual([
                '001_create_users_table',
                '002_create_kanban_tables',
                '003_add_task_priority_deadline_assignee',
            ]);

            const rows = await migrator.getAppliedMigrations();
            expect(rows).toHaveLength(3);
            expect(rows[0].name).toBe('001_create_users_table');
            expect(rows[1].name).toBe('002_create_kanban_tables');
            expect(rows[2].name).toBe('003_add_task_priority_deadline_assignee');

            expect(db.tables.has('schema_migrations')).toBe(true);
            expect(db.tables.has('users')).toBe(true);
            expect(db.tables.has('projects')).toBe(true);
            expect(db.tables.has('columns')).toBe(true);
            expect(db.tables.has('tasks')).toBe(true);
        });

        test('is idempotent when migrations are already applied (edge case)', async () => {
            await migrator.up();
            const secondRun = await migrator.up();
            expect(secondRun).toEqual([]);
        });
    });

    describe('down()', () => {
        test('rolls back the last migration step by step (happy path)', async () => {
            await migrator.up();

            const rolledBackFirst = await migrator.down(1);
            expect(rolledBackFirst).toEqual(['003_add_task_priority_deadline_assignee']);

            let remaining = await migrator.getAppliedMigrations();
            expect(remaining).toHaveLength(2);
            expect(remaining[0].name).toBe('001_create_users_table');
            expect(remaining[1].name).toBe('002_create_kanban_tables');

            const rolledBackSecond = await migrator.down(1);
            expect(rolledBackSecond).toEqual(['002_create_kanban_tables']);

            remaining = await migrator.getAppliedMigrations();
            expect(remaining).toHaveLength(1);
            expect(remaining[0].name).toBe('001_create_users_table');

            expect(db.tables.has('projects')).toBe(false);
            expect(db.tables.has('columns')).toBe(false);
            expect(db.tables.has('tasks')).toBe(false);
            expect(db.tables.has('users')).toBe(true);

            const rolledBackThird = await migrator.down(1);
            expect(rolledBackThird).toEqual(['001_create_users_table']);

            remaining = await migrator.getAppliedMigrations();
            expect(remaining).toHaveLength(0);
            expect(db.tables.has('users')).toBe(false);
        });

        test('returns empty array when there are no migrations to rollback (edge case)', async () => {
            const rolledBack = await migrator.down(1);
            expect(rolledBack).toEqual([]);
        });

        test('throws error if migration down() method is missing (error case)', async () => {
            await migrator.up();
            const badMigrator = new Migrator(db, path.join(__dirname, 'non_existent_dir'));
            await expect(badMigrator.down(1)).rejects.toThrow('Rollback failed');
        });
    });

    describe('getAvailableMigrations()', () => {
        test('returns empty array if migrations directory does not exist (edge case)', () => {
            const emptyMigrator = new Migrator(db, path.join(__dirname, 'invalid_path'));
            expect(emptyMigrator.getAvailableMigrations()).toEqual([]);
        });
    });
});
