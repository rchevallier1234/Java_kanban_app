const fs = require('node:fs');
const path = require('node:path');
const sqlite3 = require('sqlite3');

const databaseDirectory = path.resolve(
    __dirname,
    '..',
    'data',
);

const databasePath = path.join(
    databaseDirectory,
    'todo.db',
);

if (!fs.existsSync(databaseDirectory)) {
    fs.mkdirSync(databaseDirectory, {
        recursive: true,
    });
}

const database = new sqlite3.Database(
    databasePath,
    error => {
        if (error) {
            console.error(
                'Unable to create SQLite database:',
                error,
            );

            process.exit(1);
        }
    },
);

database.serialize(() => {
    database.run(`
        CREATE TABLE IF NOT EXISTS todo_items (
            id VARCHAR(36) PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            completed BOOLEAN NOT NULL DEFAULT 0
        )
    `);

    const statement = database.prepare(`
        INSERT OR REPLACE INTO todo_items (
            id,
            name,
            completed
        ) VALUES (?, ?, ?)
    `);

    statement.run(
        '11111111-1111-4111-8111-111111111111',
        'Prepare the sprint review',
        0,
    );

    statement.run(
        '22222222-2222-4222-8222-222222222222',
        'Document the database decision',
        1,
    );

    statement.run(
        '33333333-3333-4333-8333-333333333333',
        'Test the data migration',
        0,
    );

    statement.finalize();
});

database.close(error => {
    if (error) {
        console.error(
            'Unable to close SQLite database:',
            error,
        );

        process.exit(1);
    }

    console.log(
        `Legacy SQLite database created at ${databasePath}`,
    );
});