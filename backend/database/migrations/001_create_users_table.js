
module.exports = {
    name: '001_create_users_table',

    async up(db) {
        await db.execute(`
            CREATE TABLE IF NOT EXISTS users (
                id VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
                email VARCHAR(255) NOT NULL UNIQUE,
                password_hash VARCHAR(255) NOT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
    },

    async down(db) {
        await db.execute('DROP TABLE IF EXISTS users;');
    },
};
