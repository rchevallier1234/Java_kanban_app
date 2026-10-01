const nodemailer = require('nodemailer');

let transporter;

function getRequiredEnvironmentVariable(name) {
    const value = process.env[name];

    if (!value) {
        throw new Error(
            `Missing required environment variable: ${name}`,
        );
    }

    return value;
}

function escapeHtml(value) {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function getTransporter() {
    if (transporter) {
        return transporter;
    }

    const host =
        getRequiredEnvironmentVariable(
            'SMTP_HOST',
        );

    const port = Number(
        process.env.SMTP_PORT || 587,
    );

    const secure =
        process.env.SMTP_SECURE === 'true';

    const user = process.env.SMTP_USER;
    const password = process.env.SMTP_PASSWORD;

    if (
        (user && !password) ||
        (!user && password)
    ) {
        throw new Error(
            'SMTP_USER and SMTP_PASSWORD must be provided together',
        );
    }

    const options = {
        host,
        port,
        secure,
    };

    if (user && password) {
        options.auth = {
            user,
            pass: password,
        };
    }

    transporter =
        nodemailer.createTransport(options);

    return transporter;
}

function createInvitationUrl(token) {
    const frontendOrigin =
        (
            process.env.FRONTEND_ORIGIN ||
            'http://localhost:3001'
        ).replace(/\/$/, '');

    const url = new URL(
        '/invitation.html',
        frontendOrigin,
    );

    url.searchParams.set('token', token);

    return url.toString();
}

async function sendProjectInvitation({
    recipientEmail,
    projectName,
    inviterEmail,
    token,
    expiresAt,
}) {
    const mailer = getTransporter();

    const invitationUrl =
        createInvitationUrl(token);

    const safeProjectName =
        escapeHtml(projectName);

    const safeInviterEmail =
        escapeHtml(inviterEmail);

    const expirationDate =
        new Date(expiresAt);

    const formattedExpiration =
        expirationDate.toLocaleString(
            'fr-FR',
            {
                timeZone: 'Europe/Paris',
                dateStyle: 'long',
                timeStyle: 'short',
            },
        );

    const from =
        getRequiredEnvironmentVariable(
            'EMAIL_FROM',
        );

    const result = await mailer.sendMail({
        from,
        to: recipientEmail,
        subject:
            `Invitation au projet ${projectName}`,
        text: [
            `${inviterEmail} vous invite à rejoindre le projet "${projectName}" sur Atelier.`,
            '',
            `Accepter l'invitation : ${invitationUrl}`,
            '',
            `Cette invitation expire le ${formattedExpiration}.`,
            '',
            'Si vous ne connaissez pas cette personne, ignorez cet e-mail.',
        ].join('\n'),
        html: `
            <div style="font-family: Arial, sans-serif; color: #1c2b3a; line-height: 1.6;">
                <h1 style="font-size: 24px;">
                    Invitation à rejoindre un projet
                </h1>

                <p>
                    <strong>${safeInviterEmail}</strong>
                    vous invite à rejoindre le projet
                    <strong>${safeProjectName}</strong>
                    sur Atelier.
                </p>

                <p style="margin: 32px 0;">
                    <a
                        href="${escapeHtml(invitationUrl)}"
                        style="
                            display: inline-block;
                            padding: 12px 20px;
                            color: #ffffff;
                            background: #2f6f5e;
                            border-radius: 6px;
                            text-decoration: none;
                            font-weight: 600;
                        "
                    >
                        Accepter l’invitation
                    </a>
                </p>

                <p style="font-size: 13px; color: #6b7785;">
                    Cette invitation expire le
                    ${escapeHtml(formattedExpiration)}.
                </p>

                <p style="font-size: 13px; color: #6b7785;">
                    Si vous ne connaissez pas cette personne,
                    vous pouvez ignorer cet e-mail.
                </p>
            </div>
        `,
    });

    return {
        messageId: result.messageId,
        invitationUrl,
    };
}

async function verifyEmailConfiguration() {
    const mailer = getTransporter();

    return mailer.verify();
}

module.exports = {
    sendProjectInvitation,
    verifyEmailConfiguration,
    createInvitationUrl,
};