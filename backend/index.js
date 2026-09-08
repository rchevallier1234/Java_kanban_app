const path = require('node:path');

require('dotenv').config({
    path: path.join(__dirname, '..', '.env'),
    override: false,
});

const cors = require('cors');
const express = require('express');

const db = require('./db');
const getItems = require('./routes/getItems');
const addItem = require('./routes/addItem');
const updateItem = require('./routes/updateItem');
const deleteItem = require('./routes/deleteItem');
const authRoutes = require('./routes/authRoute');

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(
    cors({
        origin: process.env.FRONTEND_ORIGIN || 'http://localhost:3001',
    }),
);
app.use(express.json());

app.get('/items', getItems);
app.post('/items', addItem);
app.put('/items/:id', updateItem);
app.delete('/items/:id', deleteItem);
app.use('/auth', authRoutes);

async function startServer() {
    try {
        await db.init();

        app.listen(port, () => {
            console.log(`Server listening on port ${port}`);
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