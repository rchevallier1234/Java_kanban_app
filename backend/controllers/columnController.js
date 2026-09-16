const columnService = require('../services/columnService');

async function create(req, res) {
    try {
        const userId = req.user?.id;
        const { projectId } = req.params;
        const { name } = req.body || {};

        const column = await columnService.createColumn(userId, projectId, { name });
        return res.status(201).json(column);
    } catch (error) {
        if (
            error.code === 'INVALID_PROJECT_ID' ||
            error.code === 'INVALID_NAME'
        ) {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (error.code === 'PROJECT_NOT_FOUND') {
            return res.status(404).json({
                error: error.message,
            });
        }

        console.error('Failed to create column:', error);
        return res.status(500).json({
            error: 'Failed to create column',
        });
    }
}

async function rename(req, res) {
    try {
        const userId = req.user?.id;
        const { id } = req.params;
        const { name } = req.body || {};

        const column = await columnService.renameColumn(userId, id, name);
        return res.status(200).json(column);
    } catch (error) {
        if (
            error.code === 'INVALID_COLUMN_ID' ||
            error.code === 'INVALID_NAME'
        ) {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (error.code === 'COLUMN_NOT_FOUND') {
            return res.status(404).json({
                error: error.message,
            });
        }

        console.error('Failed to rename column:', error);
        return res.status(500).json({
            error: 'Failed to rename column',
        });
    }
}

async function remove(req, res) {
    try {
        const userId = req.user?.id;
        const { id } = req.params;

        await columnService.deleteColumn(userId, id);
        return res.status(204).send();
    } catch (error) {
        if (
            error.code === 'INVALID_COLUMN_ID' ||
            error.code === 'LAST_COLUMN'
        ) {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (error.code === 'COLUMN_NOT_FOUND') {
            return res.status(404).json({
                error: error.message,
            });
        }

        if (error.code === 'COLUMN_NOT_EMPTY') {
            return res.status(409).json({
                error: error.message,
            });
        }

        console.error('Failed to delete column:', error);
        return res.status(500).json({
            error: 'Failed to delete column',
        });
    }
}

async function reorder(req, res) {
    try {
        const userId = req.user?.id;
        const { projectId } = req.params;
        const { columnIds } = req.body || {};

        const columns = await columnService.reorderColumns(userId, projectId, columnIds);
        return res.status(200).json(columns);
    } catch (error) {
        if (
            error.code === 'INVALID_PROJECT_ID' ||
            error.code === 'INVALID_COLUMN_ORDER' ||
            error.code === 'COLUMN_ORDER_MISMATCH'
        ) {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (error.code === 'PROJECT_NOT_FOUND') {
            return res.status(404).json({
                error: error.message,
            });
        }

        console.error('Failed to reorder columns:', error);
        return res.status(500).json({
            error: 'Failed to reorder columns',
        });
    }
}

module.exports = {
    create,
    rename,
    remove,
    reorder,
};
