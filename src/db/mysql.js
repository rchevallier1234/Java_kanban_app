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

    await waitPort({
        host,
        port,
        timeout: 10000,
        waitForDns: true,
    });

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
            id VARCHAR(36) PRIMARY KEY,
            email VARCHAR(255) NOT NULL UNIQUE,
            password VARCHAR(255) NOT NULL,
            created_at TIMESTAMP NOT NULL
                DEFAULT CURRENT_TIMESTAMP
        ) DEFAULT CHARSET utf8mb4
    `);
}