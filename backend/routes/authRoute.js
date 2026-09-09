const express = require('express');
const authController = require('../controllers/authController');
const requireAuth = require('../middleware/requireAuth');

const router = express.Router();

router.post('/register', authController.register);

router.post('/login', authController.login);

router.post('/logout', authController.logout);

router.get('/me', requireAuth, (req, res) => {
    return res.status(200).json({
        userId: req.auth.userId,
    });
});

module.exports = router;