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
const userProfileMigration = require(
    './add_user_profile',
);

async function runMigrations() {
    try {
        console.log('Initializing database');

        await db.init();

        console.log(
            'Running user profile migration',
        );

        const pool = db.getPool();

        await userProfileMigration.up(pool);

        console.log(
            'User profile migration completed successfully',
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