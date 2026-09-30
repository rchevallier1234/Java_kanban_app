const crypto = require('node:crypto');

const db = require('../db');
const {
    KanbanRepository,
} = require('../db/kanban');

const INVITATION_DURATION_MS =
    48 * 60 * 60 * 1000;

function getRepository() {
    return new KanbanRepository(
        db.getPool(),
    );
}

function createError(code, message) {
    const error = new Error(message);
    error.code = code;

    return error;
}

function normalizeEmail(email) {
    if (
        typeof email !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
            email.trim(),
        )
    ) {
        throw createError(
            'INVALID_EMAIL',
            'A valid email address is required',
        );
    }

    return email.trim().toLowerCase();
}

function createInvitationToken() {
    return crypto
        .randomBytes(32)
        .toString('hex');
}

function hashInvitationToken(token) {
    return crypto
        .createHash('sha256')
        .update(token)
        .digest('hex');
}

function sanitizeInvitation(invitation) {
    return {
        id: invitation.id,
        projectId: invitation.project_id,
        email: invitation.email,
        role: invitation.role,
        expiresAt: invitation.expires_at,
        acceptedAt: invitation.accepted_at,
        createdAt: invitation.created_at,
    };
}

async function createInvitation(
    ownerId,
    projectId,
    email,
    repo = getRepository(),
) {
    if (
        typeof projectId !== 'string' ||
        projectId.trim() === ''
    ) {
        throw createError(
            'INVALID_PROJECT_ID',
            'Project ID is required',
        );
    }

    const normalizedEmail =
        normalizeEmail(email);

    const project = await repo.getProject(
        projectId,
    );

    if (!project) {
        throw createError(
            'PROJECT_NOT_FOUND',
            'Project not found',
        );
    }

    const isOwner =
        await repo.isProjectOwner(
            projectId,
            ownerId,
        );

    if (!isOwner) {
        throw createError(
            'PROJECT_OWNER_REQUIRED',
            'Only the project owner can invite members',
        );
    }

    const owner = await repo.getUser(ownerId);

    if (
        owner &&
        owner.email.toLowerCase() ===
            normalizedEmail
    ) {
        throw createError(
            'OWNER_CANNOT_BE_INVITED',
            'The project owner is already part of the project',
        );
    }

    const invitedUser =
        await repo.getUserByEmail(
            normalizedEmail,
        );

    if (invitedUser) {
        const alreadyMember =
            await repo.isProjectMember(
                projectId,
                invitedUser.id,
            );

        if (alreadyMember) {
            throw createError(
                'USER_ALREADY_MEMBER',
                'This user is already a project member',
            );
        }
    }

    await repo.revokePendingProjectInvitations(
        projectId,
        normalizedEmail,
    );

    const token = createInvitationToken();
    const tokenHash =
        hashInvitationToken(token);

    const expiresAt = new Date(
        Date.now() +
            INVITATION_DURATION_MS,
    );

    const invitation =
        await repo.createProjectInvitation({
            projectId,
            email: normalizedEmail,
            role: 'EDITOR',
            tokenHash,
            invitedBy: ownerId,
            expiresAt,
        });

    return {
        invitation:
            sanitizeInvitation(invitation),
        token,
        project,
        inviter: {
            id: owner.id,
            email: owner.email,
        },
    };
}

async function getInvitationPreview(
    token,
    repo = getRepository(),
) {
    if (
        typeof token !== 'string' ||
        token.trim() === ''
    ) {
        throw createError(
            'INVALID_INVITATION_TOKEN',
            'Invitation token is required',
        );
    }

    const tokenHash =
        hashInvitationToken(token.trim());

    const invitation =
        await repo
            .getProjectInvitationByTokenHash(
                tokenHash,
            );

    if (!invitation) {
        throw createError(
            'INVITATION_NOT_FOUND',
            'Invitation not found',
        );
    }

    if (invitation.revoked_at) {
        throw createError(
            'INVITATION_REVOKED',
            'This invitation has been revoked',
        );
    }

    if (invitation.accepted_at) {
        throw createError(
            'INVITATION_ALREADY_ACCEPTED',
            'This invitation has already been accepted',
        );
    }

    const expiresAt = new Date(
        invitation.expires_at,
    );

    if (
        Number.isNaN(expiresAt.getTime()) ||
        expiresAt.getTime() <= Date.now()
    ) {
        throw createError(
            'INVITATION_EXPIRED',
            'This invitation has expired',
        );
    }

    return {
        projectName:
            invitation.project_name,
        email: invitation.email,
        role: invitation.role,
        expiresAt:
            invitation.expires_at,
    };
}

async function acceptInvitation(
    userId,
    token,
    repo = getRepository(),
) {
    if (
        typeof token !== 'string' ||
        token.trim() === ''
    ) {
        throw createError(
            'INVALID_INVITATION_TOKEN',
            'Invitation token is required',
        );
    }

    const user = await repo.getUser(userId);

    if (!user) {
        throw createError(
            'USER_NOT_FOUND',
            'User not found',
        );
    }

    const tokenHash =
        hashInvitationToken(token.trim());

    const invitation =
        await repo
            .getProjectInvitationByTokenHash(
                tokenHash,
            );

    if (!invitation) {
        throw createError(
            'INVITATION_NOT_FOUND',
            'Invitation not found',
        );
    }

    if (invitation.revoked_at) {
        throw createError(
            'INVITATION_REVOKED',
            'This invitation has been revoked',
        );
    }

    if (invitation.accepted_at) {
        throw createError(
            'INVITATION_ALREADY_ACCEPTED',
            'This invitation has already been accepted',
        );
    }

    const expiresAt = new Date(
        invitation.expires_at,
    );

    if (
        Number.isNaN(expiresAt.getTime()) ||
        expiresAt.getTime() <= Date.now()
    ) {
        throw createError(
            'INVITATION_EXPIRED',
            'This invitation has expired',
        );
    }

    if (
        user.email.toLowerCase() !==
        invitation.email.toLowerCase()
    ) {
        throw createError(
            'INVITATION_EMAIL_MISMATCH',
            'This invitation belongs to another email address',
        );
    }

    const project = await repo.getProject(
        invitation.project_id,
    );

    if (!project) {
        throw createError(
            'PROJECT_NOT_FOUND',
            'Project not found',
        );
    }

    const member =
        await repo.addProjectMember({
            projectId:
                invitation.project_id,
            userId,
            role: invitation.role,
        });

    const accepted =
        await repo
            .markProjectInvitationAccepted(
                invitation.id,
            );

    if (!accepted) {
        throw createError(
            'INVITATION_ACCEPTANCE_FAILED',
            'Unable to accept invitation',
        );
    }

    return {
        project,
        member,
    };
}

async function getProjectMembers(
    requesterId,
    projectId,
    repo = getRepository(),
) {
    const project =
        await repo.getProjectForUser(
            projectId,
            requesterId,
        );

    if (!project) {
        throw createError(
            'PROJECT_NOT_FOUND',
            'Project not found',
        );
    }

    return repo.getProjectMembers(
        projectId,
    );
}

async function removeProjectMember(
    ownerId,
    projectId,
    memberId,
    repo = getRepository(),
) {
    const isOwner =
        await repo.isProjectOwner(
            projectId,
            ownerId,
        );

    if (!isOwner) {
        throw createError(
            'PROJECT_OWNER_REQUIRED',
            'Only the project owner can remove members',
        );
    }

    const member =
        await repo.getProjectMember(
            projectId,
            memberId,
        );

    if (!member) {
        throw createError(
            'PROJECT_MEMBER_NOT_FOUND',
            'Project member not found',
        );
    }

    await repo.unassignProjectMemberTasks(
        projectId,
        memberId,
    );

    await repo.removeProjectMember(
        projectId,
        memberId,
    );

    return true;
}

module.exports = {
    createInvitation,
    getInvitationPreview,
    acceptInvitation,
    getProjectMembers,
    removeProjectMember,
    createInvitationToken,
    hashInvitationToken,
};