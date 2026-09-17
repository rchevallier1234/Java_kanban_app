const fs = require('node:fs');
const path = require('node:path');
const cors = require('cors');
const express = require('express');
const cookieParser = require('cookie-parser');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yaml');

const authRoutes = require('./routes/authRoute');
const requireAuth = require('./middleware/requireAuth');
const eventContext = require('./middleware/eventContext');
const getItems = require('./routes/getItems');
const addItem = require('./routes/addItem');
const updateItem = require('./routes/updateItem');
const deleteItem = require('./routes/deleteItem');
const projectRoutes = require('./routes/projectRoute');
const taskRoutes = require('./routes/taskRoute');
const profileRoutes = require('./routes/ProfileRoute');
const columnRoutes = require('./routes/columnRoute');
const notificationRoutes = require('./routes/notificationRoute');
const logger = require('./logger');
const invitationRoutes = require('./routes/invitationRoute');

const app = express();

app.set('trust proxy', 1);

const frontendOrigin =
    process.env.FRONTEND_ORIGIN ||
    'http://localhost:3001';

const corsOptions = {
    origin: frontendOrigin,
    credentials: true,
    methods: [
        'GET',
        'POST',
        'PUT',
        'PATCH',
        'DELETE',
        'OPTIONS',
    ],
    allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Socket-ID',
        'X-Correlation-ID',
    ],
};

app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());
app.use(eventContext);

if (process.env.NODE_ENV !== 'test') {
    app.use((req, res, next) => {
        const traceContext = logger.getTraceContext();

        logger.info('incoming request', {
            method: req.method,
            path: req.originalUrl,
            ...traceContext,
        });

        res.on('finish', () => {
            logger.info('request completed', {
                method: req.method,
                path: req.originalUrl,
                status: res.statusCode,
                ...traceContext,
            });
        });

        next();
    });
}

const openApiPath = path.join(
    __dirname,
    'docs',
    'swaggerApi.yaml',
);

const openApiDocument = YAML.parse(
    fs.readFileSync(openApiPath, 'utf8'),
);

app.get('/api-docs.json', (req, res) => {
    return res
        .status(200)
        .json(openApiDocument);
});

app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
        customSiteTitle: 'Todo Kanban API',
        customCss:
            '.swagger-ui .topbar { display: none }',
    }),
);

app.use('/auth', authRoutes);
app.use('/api/auth', authRoutes);

app.use('/profile', profileRoutes);
app.use('/api/profile', profileRoutes);

app.use('/projects', projectRoutes);
app.use('/api/projects', projectRoutes);

app.use('/tasks', taskRoutes);
app.use('/api/tasks', taskRoutes);

app.use('/columns', columnRoutes);
app.use('/api/columns', columnRoutes);

app.use('/notifications', notificationRoutes);
app.use('/api/notifications', notificationRoutes);

app.use('/', invitationRoutes);
app.use('/api', invitationRoutes);

app.get(
    '/items',
    requireAuth,
    getItems,
);

app.post(
    '/items',
    requireAuth,
    addItem,
);

app.put(
    '/items/:id',
    requireAuth,
    updateItem,
);

app.delete(
    '/items/:id',
    requireAuth,
    deleteItem,
);

module.exports = app;