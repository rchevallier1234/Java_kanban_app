async function columnExists(
    database,
    tableName,
    columnName,
) {
    const [columns] = await database.execute(
        `SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND COLUMN_NAME = ?`,
        [
            tableName,
            columnName,
        ],
    );

    return columns.length > 0;
}

async function up(database) {
    const displayNameExists =
        await columnExists(
            database,
            'users',
            'display_name',
        );

    if (!displayNameExists) {
        await database.execute(`
            ALTER TABLE users
            ADD COLUMN display_name VARCHAR(100) NULL
            AFTER id
        `);
    }

    const updatedAtExists =
        await columnExists(
            database,
            'users',
            'updated_at',
        );

    if (!updatedAtExists) {
        await database.execute(`
            ALTER TABLE users
            ADD COLUMN updated_at TIMESTAMP NOT NULL
            DEFAULT CURRENT_TIMESTAMP
            ON UPDATE CURRENT_TIMESTAMP
            AFTER created_at
        `);
    }
}

async function down(database) {
    const updatedAtExists =
        await columnExists(
            database,
            'users',
            'updated_at',
        );

    if (updatedAtExists) {
        await database.execute(`
            ALTER TABLE users
            DROP COLUMN updated_at
        `);
    }

    const displayNameExists =
        await columnExists(
            database,
            'users',
            'display_name',
        );

    if (displayNameExists) {
        await database.execute(`
            ALTER TABLE users
            DROP COLUMN display_name
        `);
    }
}

module.exports = {
    up,
    down,
};