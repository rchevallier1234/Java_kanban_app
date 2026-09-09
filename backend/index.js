const fs = require('node:fs');
const path = require('node:path');

require('dotenv').config({
    path: path.join(__dirname, '..', '.env'),
});

const cors = require('cors');
const express = require('express');
const cookieParser = require('cookie-parser');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yaml');

const db = require('./db');
const authRoutes = require('./routes/authRoute');
const requireAuth = require('./middleware/requireAuth');
const getItems = require('./routes/getItems');
const addItem = require('./routes/addItem');
const updateItem = require('./routes/updateItem');
const deleteItem = require('./routes/deleteItem');

const app = express();
const port = Number(process.env.PORT || 3000);
const frontendOrigin =
    process.env.FRONTEND_ORIGIN || 'http://localhost:3001';

const openApiPath = path.join(
    __dirname,
    'docs',
    'swaggerApi.yaml',
);

const openApiDocument = YAML.parse(
    fs.readFileSync(openApiPath, 'utf8'),
);

app.use(
    cors({
        origin: frontendOrigin,
        credentials: true,
    }),
);

app.use(express.json());
app.use(cookieParser());

app.get('/api-docs.json', (req, res) => {
    return res.status(200).json(openApiDocument);
});

app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
        customSiteTitle: 'Todo Kanban API',
        customCss: '.swagger-ui .topbar { display: none }',
    }),
);

app.use('/auth', authRoutes);

app.get('/items', requireAuth, getItems);
app.post('/items', requireAuth, addItem);
app.put('/items/:id', requireAuth, updateItem);
app.delete('/items/:id', requireAuth, deleteItem);

async function startServer() {
    try {
        await db.init();

        app.listen(port, () => {
            console.log(`Server listening on port ${port}`);
            console.log(
                `API documentation available at http://localhost:${port}/api-docs`,
            );
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

async function gracefulShutdown() {
    try {
        await db.teardown();
    } catch (error) {
        console.error('Failed to close database:', error);
    } finally {
        process.exit(0);
    }
}

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
process.on('SIGUSR2', gracefulShutdown);

startServer();