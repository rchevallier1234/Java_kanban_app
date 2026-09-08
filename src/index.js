require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yaml');

const db = require('./db');
const authRoutes = require('./routes/authRoute');
const getItems = require('./routes/getItems');
const addItem = require('./routes/addItem');
const updateItem = require('./routes/updateItem');
const deleteItem = require('./routes/deleteItem');

const app = express();
const port = Number(process.env.PORT || 3000);

const openApiPath = path.join(
    __dirname,
    'docs',
    'swaggerApi.yaml',
);

const openApiDocument = YAML.parse(
    fs.readFileSync(openApiPath, 'utf8'),
);

app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'static')));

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

app.get('/items', getItems);
app.post('/items', addItem);
app.put('/items/:id', updateItem);
app.delete('/items/:id', deleteItem);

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