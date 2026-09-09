const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');

class Migrator {
    /**
     * @param {object} db - Database connection or pool supporting execute(sql, params) and query(sql, params)
     * @param {string} [migrationsDir] - Path to directory containing migration files
     */
    constructor(db, migrationsDir) {
        this.db = db;
        this.migrationsDir = migrationsDir || path.join(__dirname, 'migrations');
    }


    async init() {
        await this.db.execute(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
                id VARCHAR(36) PRIMARY KEY,
                name VARCHAR(255) UNIQUE NOT NULL,
                applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
    }

    getAvailableMigrations() {
        if (!fs.existsSync(this.migrationsDir)) {
            return [];
        }

        const files = fs.readdirSync(this.migrationsDir)
            .filter(file => file.endsWith('.js'))
            .sort();

        return files.map(file => {
            const migration = require(path.join(this.migrationsDir, file));
            return {
                name: migration.name || path.basename(file, '.js'),
                up: migration.up,
                down: migration.down,
            };
        });
    }
    async getAppliedMigrations() {
        await this.init();
        const [rows] = await this.db.execute(
            'SELECT id, name, applied_at FROM schema_migrations ORDER BY applied_at ASC, name ASC',
        );
        return rows || [];
    }


    async up() {
        await this.init();
        const appliedRows = await this.getAppliedMigrations();
        const appliedNames = new Set(appliedRows.map(r => r.name));
        const available = this.getAvailableMigrations();

        const newlyApplied = [];
        for (const migration of available) {
            if (!appliedNames.has(migration.name)) {
                await migration.up(this.db);
                await this.db.execute(
                    'INSERT INTO schema_migrations (id, name) VALUES (?, ?)',
                    [crypto.randomUUID(), migration.name],
                );
                newlyApplied.push(migration.name);
            }
        }

        return newlyApplied;
    }

    async down(steps = 1) {
        await this.init();
        const appliedRows = await this.getAppliedMigrations();
        if (appliedRows.length === 0) {
            return [];
        }

        const available = this.getAvailableMigrations();
        const migrationMap = new Map(available.map(m => [m.name, m]));

        const toRollback = appliedRows.slice(-steps).reverse();
        const rolledBack = [];

        for (const row of toRollback) {
            const migration = migrationMap.get(row.name);
            if (!migration || typeof migration.down !== 'function') {
                throw new Error(`Rollback failed: migration ${row.name} has no down() method.`);
            }

            await migration.down(this.db);
            await this.db.execute('DELETE FROM schema_migrations WHERE name = ?', [row.name]);
            rolledBack.push(row.name);
        }

        return rolledBack;
    }
}

module.exports = {
    Migrator,
};
