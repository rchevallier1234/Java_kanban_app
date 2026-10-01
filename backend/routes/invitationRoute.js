const express = require('express');

const invitationController = require(
    '../controllers/invitationController',
);
const {
    requireAuth,
} = require('../middleware/auth');

const router = express.Router();

router.get(
    '/invitations/preview',
    invitationController.preview,
);

router.post(
    '/invitations/accept',
    requireAuth,
    invitationController.accept,
);

router.post(
    '/projects/:projectId/invitations',
    requireAuth,
    invitationController.create,
);

router.get(
    '/projects/:projectId/members',
    requireAuth,
    invitationController.getMembers,
);

router.delete(
    '/projects/:projectId/members/:userId',
    requireAuth,
    invitationController.removeMember,
);

module.exports = router;