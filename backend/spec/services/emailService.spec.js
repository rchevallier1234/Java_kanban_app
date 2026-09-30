describe('emailService', () => {
    const originalEnvironment = process.env;

    beforeEach(() => {
        jest.resetModules();
        process.env = {
            ...originalEnvironment,
            FRONTEND_ORIGIN: 'http://localhost:3001',
            SMTP_HOST: 'smtp.example.com',
            SMTP_PORT: '587',
            SMTP_SECURE: 'false',
            SMTP_USER: 'smtp-user',
            SMTP_PASSWORD: 'smtp-password',
            EMAIL_FROM: 'Atelier <no-reply@example.com>',
        };
    });

    afterAll(() => {
        process.env = originalEnvironment;
    });

    function loadService(transport = {}) {
        const completeTransport = {
            sendMail: jest.fn().mockResolvedValue({ messageId: 'message-id' }),
            verify: jest.fn().mockResolvedValue(true),
            ...transport,
        };
        const createTransport = jest.fn(() => completeTransport);
        jest.doMock('nodemailer', () => ({ createTransport }));
        const service = require('../../services/emailService');
        return { service, transport: completeTransport, createTransport };
    }

    test('creates an invitation URL containing the token', () => {
        const { service } = loadService();
        const url = new URL(service.createInvitationUrl('abc123'));
        expect(url.origin).toBe('http://localhost:3001');
        expect(url.pathname).toMatch(/^\/invitation(?:\.html)?$/);
        expect(url.searchParams.get('token')).toBe('abc123');
    });

    test('sends text and escaped HTML invitation email', async () => {
        const { service, transport, createTransport } = loadService();
        const result = await service.sendProjectInvitation({
            recipientEmail: 'editor@example.com',
            projectName: '<Board>',
            inviterEmail: 'owner@example.com',
            token: 'token',
            expiresAt: '2026-10-02T12:00:00.000Z',
        });

        expect(createTransport).toHaveBeenCalledWith({
            host: 'smtp.example.com',
            port: 587,
            secure: false,
            auth: {
                user: 'smtp-user',
                pass: 'smtp-password',
            },
        });
        expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({
            from: 'Atelier <no-reply@example.com>',
            to: 'editor@example.com',
            subject: 'Invitation au projet <Board>',
            text: expect.stringContaining('token=token'),
            html: expect.stringContaining('&lt;Board&gt;'),
        }));
        expect(result).toEqual(expect.objectContaining({
            messageId: 'message-id',
            invitationUrl: expect.stringContaining('token=token'),
        }));
    });

    test('supports an SMTP server without authentication', async () => {
        delete process.env.SMTP_USER;
        delete process.env.SMTP_PASSWORD;
        const { service, createTransport } = loadService();

        await service.verifyEmailConfiguration();

        expect(createTransport).toHaveBeenCalledWith({
            host: 'smtp.example.com',
            port: 587,
            secure: false,
        });
    });

    test('reuses transporter and verifies configuration', async () => {
        const { service, transport, createTransport } = loadService();
        await expect(service.verifyEmailConfiguration()).resolves.toBe(true);
        await expect(service.verifyEmailConfiguration()).resolves.toBe(true);
        expect(transport.verify).toHaveBeenCalledTimes(2);
        expect(createTransport).toHaveBeenCalledTimes(1);
    });

    test('throws when SMTP_HOST is missing', async () => {
        delete process.env.SMTP_HOST;
        const { service } = loadService();
        await expect(service.verifyEmailConfiguration()).rejects.toThrow(
            'Missing required environment variable: SMTP_HOST',
        );
    });

    test('throws when only one authentication value is provided', async () => {
        delete process.env.SMTP_PASSWORD;
        const { service } = loadService();
        await expect(service.verifyEmailConfiguration()).rejects.toThrow(
            'SMTP_USER and SMTP_PASSWORD must be provided together',
        );
    });

    test('throws when EMAIL_FROM is missing', async () => {
        delete process.env.EMAIL_FROM;
        const { service } = loadService();
        await expect(
            service.sendProjectInvitation({
                recipientEmail: 'editor@example.com',
                projectName: 'Board',
                inviterEmail: 'owner@example.com',
                token: 'token',
                expiresAt: '2026-10-02T12:00:00.000Z',
            }),
        ).rejects.toThrow('Missing required environment variable: EMAIL_FROM');
    });

    test('propagates SMTP delivery errors', async () => {
        const smtpError = new Error('SMTP unavailable');
        const { service } = loadService({
            sendMail: jest.fn().mockRejectedValue(smtpError),
        });
        await expect(
            service.sendProjectInvitation({
                recipientEmail: 'editor@example.com',
                projectName: 'Board',
                inviterEmail: 'owner@example.com',
                token: 'token',
                expiresAt: '2026-10-02T12:00:00.000Z',
            }),
        ).rejects.toBe(smtpError);
    });
});
