const crypto = require('node:crypto');

const DEFAULT_COLUMNS = ['To Do', 'In Progress', 'Done'];

class KanbanRepository {

    constructor(db) {
        this.db = db;
    }

    async _execute(sql, params = []) {
        return this.db.execute(sql, params);
    }

    async _get(sql, params = []) {
        const [rows] = await this._execute(sql, params);
        return rows && rows[0] ? rows[0] : null;
    }

    async _all(sql, params = []) {
        const [rows] = await this._execute(sql, params);
        return rows || [];
    }

    async createUser({ id = crypto.randomUUID(), email, password_hash = '' }) {
        if (!email) {
            throw new Error('Email is required');
        }
        const normalizedEmail = email.trim().toLowerCase();
        await this._execute(
            'INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)',
            [id, normalizedEmail, password_hash],
        );
        return this.getUser(id);
    }

    async getUser(id) {
        return this._get('SELECT id, email, created_at FROM users WHERE id = ?', [id]);
    }

    async createProject({ id = crypto.randomUUID(), name, description = null, owner_id, withDefaultColumns = true }) {
        if (!name) {
            throw new Error('Project name is required');
        }
        if (!owner_id) {
            throw new Error('Project owner_id is required');
        }

        await this._execute(
            'INSERT INTO projects (id, name, description, owner_id) VALUES (?, ?, ?, ?)',
            [id, name, description, owner_id],
        );

        if (withDefaultColumns) {
            await this.createDefaultColumns(id);
        }

        return this.getProject(id);
    }

    async getProject(id) {
        return this._get('SELECT * FROM projects WHERE id = ?', [id]);
    }

    async getProjectsByOwner(ownerId) {
        return this._all('SELECT * FROM projects WHERE owner_id = ? ORDER BY created_at ASC', [ownerId]);
    }

    async deleteProject(id) {
        const [result] = await this._execute('DELETE FROM projects WHERE id = ?', [id]);
        return (result && (result.affectedRows > 0 || result.changes > 0)) || false;
    }

    async createColumn({ id = crypto.randomUUID(), project_id, name, order_index = 0 }) {
        if (!project_id) {
            throw new Error('Column project_id is required');
        }
        if (!name) {
            throw new Error('Column name is required');
        }

        await this._execute(
            'INSERT INTO columns (id, project_id, name, order_index) VALUES (?, ?, ?, ?)',
            [id, project_id, name, order_index],
        );

        return this.getColumn(id);
    }

    async getColumn(id) {
        return this._get('SELECT * FROM columns WHERE id = ?', [id]);
    }

    async getColumnsByProject(projectId) {
        return this._all('SELECT * FROM columns WHERE project_id = ? ORDER BY order_index ASC', [projectId]);
    }

    async deleteColumn(id) {
        const [result] = await this._execute('DELETE FROM columns WHERE id = ?', [id]);
        return (result && (result.affectedRows > 0 || result.changes > 0)) || false;
    }

    async updateColumn(id, { name }) {
        if (!id) {
            throw new Error('Column id is required');
        }
        if (!name) {
            throw new Error('Column name is required');
        }

        const [result] = await this._execute(
            'UPDATE columns SET name = ? WHERE id = ?',
            [name, id],
        );
        const affected = result && (result.affectedRows > 0 || result.changes > 0);
        if (!affected) {
            return null;
        }

        return this.getColumn(id);
    }

    async updateColumnOrder(id, orderIndex) {
        if (!id) {
            throw new Error('Column id is required');
        }

        const [result] = await this._execute(
            'UPDATE columns SET order_index = ? WHERE id = ?',
            [orderIndex, id],
        );
        const affected = result && (result.affectedRows > 0 || result.changes > 0);
        if (!affected) {
            return null;
        }

        return this.getColumn(id);
    }

    async createDefaultColumns(projectId) {
        const columns = [];
        for (let i = 0; i < DEFAULT_COLUMNS.length; i++) {
            const col = await this.createColumn({
                id: crypto.randomUUID(),
                project_id: projectId,
                name: DEFAULT_COLUMNS[i],
                order_index: i,
            });
            columns.push(col);
        }
        return columns;
    }

    async createTask({ id = crypto.randomUUID(), column_id, project_id, title, description = null }) {
        if (!column_id) {
            throw new Error('Task column_id is required');
        }
        if (!project_id) {
            throw new Error('Task project_id is required');
        }
        if (!title) {
            throw new Error('Task title is required');
        }

        await this._execute(
            'INSERT INTO tasks (id, column_id, project_id, title, description) VALUES (?, ?, ?, ?, ?)',
            [id, column_id, project_id, title, description],
        );

        return this.getTask(id);
    }

    async getTask(id) {
        return this._get('SELECT * FROM tasks WHERE id = ?', [id]);
    }

    async getTasksByColumn(columnId) {
        return this._all('SELECT * FROM tasks WHERE column_id = ? ORDER BY created_at ASC', [columnId]);
    }

    async getTasksByProject(projectId) {
        return this._all('SELECT * FROM tasks WHERE project_id = ? ORDER BY created_at ASC', [projectId]);
    }

    async updateTaskColumn(id, columnId) {
        if (!id) {
            throw new Error('Task id is required');
        }
        if (!columnId) {
            throw new Error('Task column_id is required');
        }

        const [result] = await this._execute(
            'UPDATE tasks SET column_id = ? WHERE id = ?',
            [columnId, id],
        );
        const affected = result && (result.affectedRows > 0 || result.changes > 0);
        if (!affected) {
            return null;
        }

        return this.getTask(id);
    }

    async updateTask(id, { title, description = null }) {
        if (!id) {
            throw new Error('Task id is required');
        }
        if (!title) {
            throw new Error('Task title is required');
        }

        const [result] = await this._execute(
            'UPDATE tasks SET title = ?, description = ? WHERE id = ?',
            [title, description, id],
        );
        const affected = result && (result.affectedRows > 0 || result.changes > 0);
        if (!affected) {
            return null;
        }

        return this.getTask(id);
    }

    async deleteTask(id) {
        const [result] = await this._execute('DELETE FROM tasks WHERE id = ?', [id]);
        return (result && (result.affectedRows > 0 || result.changes > 0)) || false;
    }
}

module.exports = {
    DEFAULT_COLUMNS,
    KanbanRepository,
};
