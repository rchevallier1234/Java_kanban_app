const fs = require('node:fs');
const path = require('node:path');
const sqlite3 = require('sqlite3');
const mysql = require('mysql2/promise');

require('dotenv').config({
    path: path.resolve(__dirname, '..', '..', '..', '.env'),
});

function getRequiredEnvironmentVariable(name) {
    const value = process.env[name];

    if (!value) {
        throw new Error(
            `Missing required environment variable: ${name}`,
        );
    }

    return value;
}

function openSQLiteDatabase(databasePath) {
    return new Promise((resolve, reject) => {
        const database = new sqlite3.Database(
            databasePath,
            sqlite3.OPEN_READONLY,
            error => {
                if (error) {
                    reject(error);
                    return;
                }

                resolve(database);
            },
        );
    });
}

function readSQLiteItems(database) {
    return new Promise((resolve, reject) => {
        database.all(
            `SELECT
                id,
                name,
                completed
            FROM todo_items`,
            (error, rows) => {
                if (error) {
                    reject(error);
                    return;
                }

                resolve(rows);
            },
        );
    });
}

function closeSQLiteDatabase(database) {
    return new Promise((resolve, reject) => {
        database.close(error => {
            if (error) {
                reject(error);
                return;
            }

            resolve();
        });
    });
}

async function migrate() {
    const sqlitePath = path.resolve(
        getRequiredEnvironmentVariable(
            'SQLITE_DB_LOCATION',
        ),
    );

    if (!fs.existsSync(sqlitePath)) {
        throw new Error(
            `SQLite database not found: ${sqlitePath}`,
        );
    }

    const mysqlConfig = {
        host: getRequiredEnvironmentVariable(
            'MYSQL_HOST',
        ),
        port: Number(process.env.MYSQL_PORT || 3306),
        user: getRequiredEnvironmentVariable(
            'MYSQL_USER',
        ),
        password: getRequiredEnvironmentVariable(
            'MYSQL_PASSWORD',
        ),
        database: getRequiredEnvironmentVariable(
            'MYSQL_DB',
        ),
        charset: 'utf8mb4',
    };

    let sqliteDatabase;
    let mysqlConnection;

    try {
        sqliteDatabase = await openSQLiteDatabase(
            sqlitePath,
        );

        const items = await readSQLiteItems(
            sqliteDatabase,
        );

        mysqlConnection =
            await mysql.createConnection(mysqlConfig);

        await mysqlConnection.beginTransaction();

        let imported = 0;
        let skipped = 0;

        for (const item of items) {
            const [result] = await mysqlConnection.execute(
                `INSERT IGNORE INTO todo_items (
                    id,
                    name,
                    completed
                ) VALUES (?, ?, ?)`,
                [
                    item.id,
                    item.name,
                    item.completed ? 1 : 0,
                ],
            );

            if (result.affectedRows === 1) {
                imported += 1;
            } else {
                skipped += 1;
            }
        }

        const [[destinationCount]] =
            await mysqlConnection.execute(
                `SELECT COUNT(*) AS total
                FROM todo_items`,
            );

        await mysqlConnection.commit();

        console.log(`SQLite items found: ${items.length}`);
        console.log(`MySQL items imported: ${imported}`);
        console.log(`Existing items skipped: ${skipped}`);
        console.log(
            `MySQL total items: ${destinationCount.total}`,
        );
        console.log('Migration completed successfully');
    } catch (error) {
        if (mysqlConnection) {
            await mysqlConnection.rollback();
        }

        throw error;
    } finally {
        if (sqliteDatabase) {
            await closeSQLiteDatabase(
                sqliteDatabase,
            );
        }

        if (mysqlConnection) {
            await mysqlConnection.end();
        }
    }
}

migrate().catch(error => {
    console.error('Migration failed:', error);
    process.exit(1);
});