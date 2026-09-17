const express = require('express');
const projectController = require('../controllers/projectController');
const { requireAuth } = require('../middleware/auth');

const taskController = require('../controllers/taskController');
const columnController = require('../controllers/columnController');

const router = express.Router();

router.use(requireAuth);

router.post('/', projectController.create);
router.get('/', projectController.getAll);
router.get('/:id', projectController.getById);
router.post('/:projectId/tasks', taskController.create);
router.post('/:projectId/columns', columnController.create);
router.patch('/:projectId/columns/reorder', columnController.reorder);

module.exports = router;
