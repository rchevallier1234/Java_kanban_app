const path = require('node:path');

require('dotenv').config({
    path: path.resolve(
        __dirname,
        '..',
        '..',
        '..',
        '.env',
    ),
});

const db = require('..');

const migrations = [
    {
        name: 'user profile',
        migration: require(
            './add_user_profile',
        ),
    },
    {
        name: 'project collaboration',
        migration: require(
            './add_project_collaboration',
        ),
    },
];

async function runMigrations() {
    try {
        console.log('Initializing database');

        await db.init();

        const pool = db.getPool();

        for (const item of migrations) {
            console.log(
                `Running ${item.name} migration`,
            );

            await item.migration.up(pool);

            console.log(
                `${item.name} migration completed successfully`,
            );
        }

        console.log(
            'Database migrations completed successfully',
        );
    } catch (error) {
        console.error(
            'Database migration failed:',
            error,
        );

        process.exitCode = 1;
    } finally {
        try {
            await db.teardown();
        } catch (error) {
            console.error(
                'Unable to close database connection:',
                error,
            );

            process.exitCode = 1;
        }
    }
}

runMigrations();