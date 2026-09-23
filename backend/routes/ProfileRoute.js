const express = require('express');
const profileController = require(
    '../controllers/profileController',
);
const {
    requireAuth,
} = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get(
    '/',
    profileController.getProfile,
);

router.patch(
    '/',
    profileController.updateProfile,
);

router.patch(
    '/password',
    profileController.changePassword,
);

router.get(
    '/export',
    profileController.exportData,
);

router.delete(
    '/',
    profileController.deleteAccount,
);

module.exports = router;