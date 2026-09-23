const express = require('express');
const columnController = require('../controllers/columnController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.patch('/:id', columnController.rename);
router.delete('/:id', columnController.remove);

module.exports = router;
