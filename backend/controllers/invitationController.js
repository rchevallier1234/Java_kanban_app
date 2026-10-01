const invitationService = require(
    '../services/invitationService',
);
const emailService = require(
    '../services/emailService',
);
const logger = require('../logger');
const { publishDomainEvent } = require('../events/publisher');
const { EVENT_TYPES } = require('../events/types');
const { getEventContext } = require('../middleware/eventContext');

function handleError(res, error) {
    if (
        error.code === 'INVALID_EMAIL' ||
        error.code ===
            'INVALID_PROJECT_ID' ||
        error.code ===
            'INVALID_INVITATION_TOKEN'
    ) {
        return res.status(400).json({
            error: error.message,
        });
    }

    if (
        error.code ===
            'PROJECT_OWNER_REQUIRED' ||
        error.code ===
            'INVITATION_EMAIL_MISMATCH'
    ) {
        return res.status(403).json({
            error: error.message,
        });
    }

    if (
        error.code ===
            'PROJECT_NOT_FOUND' ||
        error.code ===
            'INVITATION_NOT_FOUND' ||
        error.code ===
            'USER_NOT_FOUND' ||
        error.code ===
            'PROJECT_MEMBER_NOT_FOUND'
    ) {
        return res.status(404).json({
            error: error.message,
        });
    }

    if (
        error.code ===
            'OWNER_CANNOT_BE_INVITED' ||
        error.code ===
            'USER_ALREADY_MEMBER' ||
        error.code ===
            'INVITATION_ALREADY_ACCEPTED'
    ) {
        return res.status(409).json({
            error: error.message,
        });
    }

    if (
        error.code ===
            'INVITATION_EXPIRED' ||
        error.code ===
            'INVITATION_REVOKED'
    ) {
        return res.status(410).json({
            error: error.message,
        });
    }

    logger.error(
        'Invitation operation failed',
        {
            error,
        },
    );

    return res.status(500).json({
        error:
            'Unable to complete invitation operation',
    });
}

async function create(req, res) {
    try {
        const ownerId = req.user.id;
        const { projectId } = req.params;
        const { email } = req.body || {};

        const result =
            await invitationService
                .createInvitation(
                    ownerId,
                    projectId,
                    email,
                );

        try {
            await emailService
                .sendProjectInvitation({
                    recipientEmail:
                        result.invitation.email,
                    projectName:
                        result.project.name,
                    inviterEmail:
                        result.inviter.email,
                    token: result.token,
                    expiresAt:
                        result.invitation
                            .expiresAt,
                });
        } catch (emailError) {
            logger.error(
                'Unable to send project invitation email',
                {
                    error: emailError,
                    projectId,
                    invitationId:
                        result.invitation.id,
                },
            );

            return res.status(502).json({
                error:
                    'Invitation created but email delivery failed',
            });
        }

        logger.info(
            'Project invitation sent',
            {
                invitationId:
                    result.invitation.id,
                projectId,
                ownerId,
            },
        );

        return res.status(201).json({
            invitation:
                result.invitation,
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function preview(req, res) {
    try {
        const { token } = req.query;

        const invitation =
            await invitationService
                .getInvitationPreview(token);

        return res.status(200).json({
            invitation,
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function accept(req, res) {
    try {
        const userId = req.user.id;
        const { token } = req.body || {};

        const result =
            await invitationService
                .acceptInvitation(
                    userId,
                    token,
                );

        logger.info(
            'Project invitation accepted',
            {
                projectId:
                    result.project.id,
                userId,
            },
        );

        publishDomainEvent(
            EVENT_TYPES.MEMBER_JOINED,
            {
                projectId:
                    result.project.id,
                payload: {
                    member: result.member,
                },
            },
            getEventContext(req),
        );

        return res.status(200).json({
            project: result.project,
            member: result.member,
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function getMembers(req, res) {
    try {
        const requesterId = req.user.id;
        const { projectId } = req.params;

        const members =
            await invitationService
                .getProjectMembers(
                    requesterId,
                    projectId,
                );

        return res.status(200).json({
            members,
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function removeMember(req, res) {
    try {
        const ownerId = req.user.id;
        const {
            projectId,
            userId,
        } = req.params;

        await invitationService
            .removeProjectMember(
                ownerId,
                projectId,
                userId,
            );

        logger.info(
            'Project member removed',
            {
                projectId,
                removedUserId: userId,
                ownerId,
            },
        );

        publishDomainEvent(
            EVENT_TYPES.MEMBER_REMOVED,
            {
                projectId,
                payload: { userId },
            },
            getEventContext(req),
        );

        return res.status(204).send();
    } catch (error) {
        return handleError(res, error);
    }
}

module.exports = {
    create,
    preview,
    accept,
    getMembers,
    removeMember,
};