const fs = require('node:fs');
const mysql = require('mysql2/promise');
const waitPort = require('wait-port');
const { hashPassword, verifyPassword } = require('./password');

let pool;

function readConfigValue(value, filePath) {
    return filePath
        ? fs.readFileSync(filePath, 'utf8').trim()
        : value;
}

function getRequiredConfig(name, fileName) {
    const value = readConfigValue(
        process.env[name],
        process.env[fileName],
    );

    if (!value) {
        throw new Error(
            `Missing required environment variable: ${name}`,
        );
    }

    return value;
}

function ensureInitialized() {
    if (!pool) {
        throw new Error('Database has not been initialized');
    }
}

function mapItem(item) {
    return {
        ...item,
        completed: item.completed === 1,
    };
}
async function init() {
    const host = getRequiredConfig(
        'MYSQL_HOST',
        'MYSQL_HOST_FILE',
    );
    const user = getRequiredConfig(
        'MYSQL_USER',
        'MYSQL_USER_FILE',
    );
    const password = getRequiredConfig(
        'MYSQL_PASSWORD',
        'MYSQL_PASSWORD_FILE',
    );
    const database = getRequiredConfig(
        'MYSQL_DB',
        'MYSQL_DB_FILE',
    );
    const port = Number(process.env.MYSQL_PORT || 3306);

    if (
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535
    ) {
        throw new Error('MYSQL_PORT must be a valid TCP port');
    }

    if (!/^[a-zA-Z0-9_]+$/.test(database)) {
        throw new Error('MYSQL_DB contains invalid characters');
    }

    await waitPort({
        host,
        port,
        timeout: 10000,
        waitForDns: true,
    });

    const setupConnection = await mysql.createConnection({
        host,
        port,
        user,
        password,
        charset: 'utf8mb4',
    });

    await setupConnection.query(
        `CREATE DATABASE IF NOT EXISTS \`${database}\`
        CHARACTER SET utf8mb4
        COLLATE utf8mb4_unicode_ci`,
    );

    await setupConnection.end();

    pool = mysql.createPool({
        connectionLimit: 5,
        host,
        port,
        user,
        password,
        database,
        charset: 'utf8mb4',
    });

    await pool.execute(`
        CREATE TABLE IF NOT EXISTS todo_items (
            id VARCHAR(36) PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            completed BOOLEAN NOT NULL DEFAULT FALSE
        ) DEFAULT CHARSET utf8mb4
    `);

    await pool.execute(`
        CREATE TABLE IF NOT EXISTS users (
            id VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
            email VARCHAR(255) NOT NULL UNIQUE,
            password_hash VARCHAR(255) NOT NULL,
            created_at TIMESTAMP NOT NULL
                DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.execute(`
        ALTER TABLE users
        CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    `);

    const { Migrator } = require('../database/migrator');
    const migrator = new Migrator(pool);
    await migrator.up();
}

function getPool() {
    ensureInitialized();
    return pool;
}

async function teardown() {
    if (!pool) {
        return;
    }

    await pool.end();
    pool = undefined;
}

async function getItems() {
    ensureInitialized();

    const [rows] = await pool.execute(
        'SELECT id, name, completed FROM todo_items',
    );

    return rows.map(mapItem);
}

async function getItem(id) {
    ensureInitialized();

    const [rows] = await pool.execute(
        `SELECT
            id,
            name,
            completed
        FROM todo_items
        WHERE id = ?`,
        [id],
    );

    return rows[0] ? mapItem(rows[0]) : undefined;
}

async function storeItem(item) {
    ensureInitialized();

    await pool.execute(
        `INSERT INTO todo_items (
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
}

async function updateItem(id, item) {
    ensureInitialized();

    await pool.execute(
        `UPDATE todo_items
        SET name = ?, completed = ?
        WHERE id = ?`,
        [
            item.name,
            item.completed ? 1 : 0,
            id,
        ],
    );
}

async function removeItem(id) {
    ensureInitialized();

    await pool.execute(
        'DELETE FROM todo_items WHERE id = ?',
        [id],
    );
}

async function createUser(user) {
    ensureInitialized();

    const email = user.email.trim().toLowerCase();
    const passwordHash = await hashPassword(user.password);

    await pool.execute(
        `INSERT INTO users (
            id,
            email,
            password_hash
        ) VALUES (?, ?, ?)`,
        [
            user.id,
            email,
            passwordHash,
        ],
    );

    return {
        id: user.id,
        email,
    };
}

async function getUserByEmail(email) {
    ensureInitialized();

    const normalizedEmail = email.trim().toLowerCase();

    const [rows] = await pool.execute(
        `SELECT
            id,
            email,
            created_at AS createdAt
        FROM users
        WHERE email = ?`,
        [normalizedEmail],
    );

    return rows[0];
}

async function authenticateUser(email, password) {
    ensureInitialized();

    const normalizedEmail = email.trim().toLowerCase();

    const [rows] = await pool.execute(
        `SELECT
            id,
            email,
            password_hash AS passwordHash,
            created_at AS createdAt
        FROM users
        WHERE email = ?`,
        [normalizedEmail],
    );

    const user = rows[0];

    if (!user) {
        return undefined;
    }

    const passwordIsValid = await verifyPassword(
        password,
        user.passwordHash,
    );

    if (!passwordIsValid) {
        return undefined;
    }

    return {
        id: user.id,
        email: user.email,
        createdAt: user.createdAt,
    };
}

async function getUserById(id) {
    ensureInitialized();

    const [rows] = await pool.execute(
        `SELECT
            id,
            display_name AS displayName,
            email,
            password_hash AS passwordHash,
            created_at AS createdAt,
            updated_at AS updatedAt
        FROM users
        WHERE id = ?`,
        [id],
    );

    return rows[0];
}

async function updateUserProfile(
    id,
    displayName,
    email,
) {
    ensureInitialized();

    await pool.execute(
        `UPDATE users
        SET display_name = ?, email = ?
        WHERE id = ?`,
        [
            displayName || null,
            email,
            id,
        ],
    );

    return getUserById(id);
}

async function updateUserPassword(
    id,
    passwordHash,
) {
    ensureInitialized();

    await pool.execute(
        `UPDATE users
        SET password_hash = ?
        WHERE id = ?`,
        [
            passwordHash,
            id,
        ],
    );
}

async function deleteUser(id) {
    ensureInitialized();

    const [result] = await pool.execute(
        `DELETE FROM users
        WHERE id = ?`,
        [id],
    );

    return result.affectedRows === 1;
}

module.exports = {
    init,
    teardown,
    getPool,
    getItems,
    getItem,
    storeItem,
    updateItem,
    removeItem,
    createUser,
    getUserByEmail,
    authenticateUser,
    getUserById,
    updateUserProfile,
    updateUserPassword,
    deleteUser,
};