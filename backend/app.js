const cors = require('cors');
const express = require('express');

const getItems = require('./routes/getItems');
const addItem = require('./routes/addItem');
const updateItem = require('./routes/updateItem');
const deleteItem = require('./routes/deleteItem');
const authRoutes = require('./routes/authRoute');
const projectRoutes = require('./routes/projectRoute');
const taskRoutes = require('./routes/taskRoute');

const app = express();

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
app.use('/api/projects', projectRoutes);
app.use('/api/tasks', taskRoutes);

module.exports = app;
