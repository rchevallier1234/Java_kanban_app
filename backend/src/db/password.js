const {
    randomBytes,
    scrypt: scryptCallback,
    timingSafeEqual,
} = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;

async function hashPassword(password) {
    if (typeof password !== 'string' || password.length < 6) {
        throw new Error(
            'Password must contain at least 6 characters',
        );
    }

    const salt = randomBytes(16).toString('hex');
    const derivedKey = await scrypt(
        password,
        salt,
        KEY_LENGTH,
    );

    return `scrypt:${salt}:${derivedKey.toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
    if (
        typeof password !== 'string' ||
        typeof storedHash !== 'string'
    ) {
        return false;
    }

    const [algorithm, salt, hash] = storedHash.split(':');

    if (algorithm !== 'scrypt' || !salt || !hash) {
        return false;
    }

    const storedKey = Buffer.from(hash, 'hex');
    const derivedKey = await scrypt(
        password,
        salt,
        storedKey.length,
    );

    return (
        storedKey.length === derivedKey.length &&
        timingSafeEqual(storedKey, derivedKey)
    );
}

module.exports = {
    hashPassword,
    verifyPassword,
};