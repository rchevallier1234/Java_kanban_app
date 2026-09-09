const request = require('supertest');
jest.mock('uuid', () => ({ v4: () => 'mock-uuid' }));
const app = require('../../app');
const db = require('../../db');

jest.mock('../../db', () => ({
    getUserByEmail: jest.fn(),
    createUser: jest.fn(),
    authenticateUser: jest.fn(),
}));

describe('Auth Routes (/auth)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('POST /auth/register', () => {
        test('returns 201 Created on valid credentials', async () => {
            db.getUserByEmail.mockResolvedValue(null);
            db.createUser.mockResolvedValue({
                id: 'user-id-1',
                email: 'test@example.com',
            });

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'test@example.com',
                    password: 'LongPassword1234!',
                });

            expect(res.status).toBe(201);
            expect(res.body.user).toEqual({
                id: 'user-id-1',
                email: 'test@example.com',
            });
        });

        test('returns 409 Conflict when user already exists', async () => {
            db.getUserByEmail.mockResolvedValue({ id: 'existing-id', email: 'test@example.com' });

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'test@example.com',
                    password: 'LongPassword1234!',
                });

            expect(res.status).toBe(409);
            expect(res.body.error).toMatch(/already exists/i);
        });
    });

    describe('POST /auth/login', () => {
        test('returns 200 OK and user info on valid credentials', async () => {
            db.authenticateUser.mockResolvedValue({
                id: 'user-id-1',
                email: 'test@example.com',
                createdAt: '2026-09-09T00:00:00.000Z',
            });

            const res = await request(app)
                .post('/auth/login')
                .send({
                    email: 'test@example.com',
                    password: 'LongPassword1234!',
                });

            expect(res.status).toBe(200);
            expect(res.body.user).toEqual({
                id: 'user-id-1',
                email: 'test@example.com',
                createdAt: '2026-09-09T00:00:00.000Z',
            });
        });

        test('returns 401 Unauthorized on invalid credentials', async () => {
            db.authenticateUser.mockResolvedValue(undefined);

            const res = await request(app)
                .post('/auth/login')
                .send({
                    email: 'test@example.com',
                    password: 'WrongPassword!',
                });

            expect(res.status).toBe(401);
            expect(res.body.error).toMatch(/invalid email or password/i);
        });

        test('returns 400 Bad Request on invalid email format or empty password', async () => {
            const resBadEmail = await request(app)
                .post('/auth/login')
                .send({
                    email: 'not-an-email',
                    password: 'password',
                });

            expect(resBadEmail.status).toBe(400);

            const resNoPass = await request(app)
                .post('/auth/login')
                .send({
                    email: 'test@example.com',
                    password: '',
                });

            expect(resNoPass.status).toBe(400);
        });
    });
});
