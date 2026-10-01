const columnService = require(
    '../services/columnService',
);
const logger = require('../logger');
const { publishDomainEvent } = require('../events/publisher');
const { EVENT_TYPES } = require('../events/types');
const { getEventContext } = require('../middleware/eventContext');

async function create(req, res) {
    try {
        const userId = req.user?.id;
        const { projectId } = req.params;
        const {
            name,
            order_index,
        } = req.body || {};

        const column =
            await columnService.createColumn(
                userId,
                projectId,
                {
                    name,
                    order_index,
                },
            );

        logger.info('column created', {
            columnId: column.id,
            projectId,
            userId,
        });

        publishDomainEvent(
            EVENT_TYPES.COLUMN_CREATED,
            {
                projectId: column?.project_id ?? projectId,
                payload: { column },
            },
            getEventContext(req),
        );

        return res.status(201).json(column);
    } catch (error) {
        if (
            error.code === 'INVALID_PROJECT_ID' ||
            error.code === 'INVALID_NAME' ||
            error.code === 'INVALID_ORDER_INDEX'
        ) {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (error.code === 'PROJECT_NOT_FOUND') {
            return res.status(404).json({
                error: 'Project not found',
            });
        }

        logger.error(
            'Failed to create column',
            { error },
        );

        return res.status(500).json({
            error: 'Failed to create column',
        });
    }
}

async function rename(req, res) {
    try {
        const userId = req.user?.id;
        const { id } = req.params;
        const payload = req.body;

        if (
            !payload ||
            typeof payload !== 'object' ||
            Array.isArray(payload)
        ) {
            return res.status(400).json({
                error: 'Request body must be an object',
            });
        }

        const allowedKeys = ['name'];
        const payloadKeys = Object.keys(payload);

        if (
            payloadKeys.length === 0 ||
            payloadKeys.some(
                key => !allowedKeys.includes(key),
            )
        ) {
            return res.status(400).json({
                error: 'Only name can be updated',
            });
        }

        const { name } = payload;

        const column =
            await columnService.updateColumn(
                userId,
                id,
                { name },
            );

        logger.info('column renamed', {
            columnId: id,
            userId,
        });

        publishDomainEvent(
            EVENT_TYPES.COLUMN_RENAMED,
            {
                projectId: column?.project_id,
                payload: { column },
            },
            getEventContext(req),
        );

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
                error: 'Column not found',
            });
        }

        logger.error(
            'Failed to rename column',
            { error },
        );

        return res.status(500).json({
            error: 'Failed to rename column',
        });
    }
}

async function reorder(req, res) {
    try {
        const userId = req.user?.id;
        const { projectId } = req.params;
        const payload = req.body;

        let columnsList;

        if (Array.isArray(payload)) {
            columnsList = payload;
        } else if (
            payload &&
            Array.isArray(payload.columns)
        ) {
            columnsList = payload.columns;
        } else {
            return res.status(400).json({
                error:
                    'Request body must contain an array of columns or a columns property with an array',
            });
        }

        const columns =
            await columnService.reorderColumns(
                userId,
                projectId,
                columnsList,
            );

        logger.info('columns reordered', {
            projectId,
            userId,
            count: columns.length,
        });

        publishDomainEvent(
            EVENT_TYPES.COLUMNS_REORDERED,
            {
                projectId,
                payload: { columns },
            },
            getEventContext(req),
        );

        return res.status(200).json(columns);
    } catch (error) {
        if (
            error.code === 'INVALID_PROJECT_ID' ||
            error.code === 'INVALID_COLUMNS_ARRAY' ||
            error.code === 'INVALID_COLUMN_ORDER' ||
            error.code === 'COLUMN_ORDER_MISMATCH' ||
            error.code === 'INVALID_COLUMN_ID' ||
            error.code === 'DUPLICATE_COLUMN_ID' ||
            error.code === 'INVALID_ORDER_INDEX' ||
            error.code === 'COLUMN_NOT_IN_PROJECT'
        ) {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (error.code === 'PROJECT_NOT_FOUND') {
            return res.status(404).json({
                error: 'Project not found',
            });
        }

        logger.error(
            'Failed to reorder columns',
            { error },
        );

        return res.status(500).json({
            error: 'Failed to reorder columns',
        });
    }
}

async function remove(req, res) {
    try {
        const userId = req.user?.id;
        const { id } = req.params;

        const moveToColumnId =
            req.query?.moveToColumnId ||
            req.body?.moveToColumnId;

        const cascade =
            req.query?.cascade === 'true' ||
            req.body?.cascade === true;

        const column =
            await columnService.deleteColumn(
                userId,
                id,
                {
                    moveToColumnId,
                    cascade,
                },
            );

        logger.info('column deleted', {
            columnId: id,
            userId,
        });

        publishDomainEvent(
            EVENT_TYPES.COLUMN_DELETED,
            {
                projectId: column?.project_id,
                payload: { columnId: column?.id ?? id },
            },
            getEventContext(req),
        );

        return res.status(204).send();
    } catch (error) {
        if (
            error.code === 'INVALID_COLUMN_ID' ||
            error.code === 'INVALID_TARGET_COLUMN' ||
            error.code === 'SAME_TARGET_COLUMN' ||
            error.code ===
                'TARGET_COLUMN_NOT_IN_PROJECT' ||
            error.code === 'LAST_COLUMN'
        ) {
            return res.status(400).json({
                error: error.message,
            });
        }

        if (error.code === 'COLUMN_NOT_EMPTY') {
            return res.status(409).json({
                error: error.message,
            });
        }

        if (error.code === 'COLUMN_NOT_FOUND') {
            return res.status(404).json({
                error: 'Column not found',
            });
        }

        logger.error(
            'Failed to delete column',
            { error },
        );

        return res.status(500).json({
            error: 'Failed to delete column',
        });
    }
}

module.exports = {
    create,
    rename,
    reorder,
    remove,
};