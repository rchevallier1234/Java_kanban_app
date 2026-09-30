const crypto = require('node:crypto');

function toMysqlDateTime(value, db) {
    if (!value || db.tables) {
        return value;
    }

    const parsed = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        return value;
    }

    const pad = number => String(number).padStart(2, '0');
    return `${parsed.getUTCFullYear()}-${pad(parsed.getUTCMonth() + 1)}-${pad(parsed.getUTCDate())} ${pad(parsed.getUTCHours())}:${pad(parsed.getUTCMinutes())}:${pad(parsed.getUTCSeconds())}`;
}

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

    async updateColumn(id, fields = {}) {
        if (!id) {
            throw new Error('Column id is required');
        }

        const allowedFields = ['name', 'order_index'];
        const updates = [];
        const params = [];

        for (const field of allowedFields) {
            if (fields[field] !== undefined) {
                updates.push(`${field} = ?`);
                params.push(fields[field]);
            }
        }

        if (updates.length === 0) {
            return this.getColumn(id);
        }

        params.push(id);
        const sql = `UPDATE columns SET ${updates.join(', ')} WHERE id = ?`;
        const [result] = await this._execute(sql, params);
        const affected = result && (result.affectedRows > 0 || result.changes > 0);
        if (!affected) {
            return null;
        }

        return this.getColumn(id);
    }

    async reorderColumns(projectId, columnOrders) {
        if (!projectId) {
            throw new Error('Project id is required');
        }
        if (!Array.isArray(columnOrders)) {
            throw new Error('Column orders must be an array');
        }

        for (const item of columnOrders) {
            await this._execute(
                'UPDATE columns SET order_index = ? WHERE id = ? AND project_id = ?',
                [item.order_index, item.id, projectId],
            );
        }

        return this.getColumnsByProject(projectId);
    }

    async moveTasksToColumn(fromColumnId, toColumnId) {
        if (!fromColumnId || !toColumnId) {
            throw new Error('Source and destination column IDs are required');
        }

        const [result] = await this._execute(
            'UPDATE tasks SET column_id = ? WHERE column_id = ?',
            [toColumnId, fromColumnId],
        );

        return (result && (result.affectedRows || result.changes)) || 0;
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

    async createTask({ id = crypto.randomUUID(), column_id, project_id, title, description = null, priority = 'MEDIUM', due_date = null, assigned_to = null }) {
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
            'INSERT INTO tasks (id, column_id, project_id, title, description, priority, due_date, assigned_to) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [id, column_id, project_id, title, description, priority, toMysqlDateTime(due_date, this.db), assigned_to],
        );

        return this.getTask(id);
    }

    async getTask(id) {
        return this._get('SELECT * FROM tasks WHERE id = ?', [id]);
    }

    async getTasksByColumn(columnId) {
        return this._all('SELECT * FROM tasks WHERE column_id = ? ORDER BY created_at ASC', [columnId]);
    }

    async getTasksByProject(projectId, filters = {}) {
        let sql = 'SELECT * FROM tasks WHERE project_id = ?';
        const params = [projectId];

        if (filters.priority) {
            sql += ' AND priority = ?';
            params.push(filters.priority);
        }

        if (filters.due_date) {
            sql += ' AND DATE(due_date) = DATE(?)';
            params.push(filters.due_date);
        }

        sql += ' ORDER BY created_at ASC';

        return this._all(sql, params);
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

    async updateTask(id, fields = {}) {
        if (!id) {
            throw new Error('Task id is required');
        }

        const allowedFields = ['title', 'description', 'priority', 'due_date', 'assigned_to'];
        const updates = [];
        const params = [];

        for (const field of allowedFields) {
            if (fields[field] !== undefined) {
                updates.push(`${field} = ?`);
                params.push(field === 'due_date' ? toMysqlDateTime(fields[field], this.db) : fields[field]);
            }
        }

        if (updates.length === 0) {
            return this.getTask(id);
        }

        params.push(id);
        const sql = `UPDATE tasks SET ${updates.join(', ')} WHERE id = ?`;
        const [result] = await this._execute(sql, params);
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

        async getUserByEmail(email) {
        if (!email) {
            return null;
        }

        const normalizedEmail =
            email.trim().toLowerCase();

        return this._get(
            `SELECT
                id,
                display_name,
                email,
                created_at
            FROM users
            WHERE email = ?`,
            [normalizedEmail],
        );
    }

    async getProjectsForUser(userId) {
        return this._all(
            `SELECT DISTINCT
                p.*,
                CASE
                    WHEN p.owner_id = ?
                        THEN 'OWNER'
                    ELSE pm.role
                END AS current_user_role
            FROM projects p
            LEFT JOIN project_members pm
                ON pm.project_id = p.id
                AND pm.user_id = ?
            WHERE p.owner_id = ?
                OR pm.user_id IS NOT NULL
            ORDER BY p.created_at ASC`,
            [
                userId,
                userId,
                userId,
            ],
        );
    }

    async getProjectForUser(
        projectId,
        userId,
    ) {
        return this._get(
            `SELECT
                p.*,
                CASE
                    WHEN p.owner_id = ?
                        THEN 'OWNER'
                    ELSE pm.role
                END AS current_user_role
            FROM projects p
            LEFT JOIN project_members pm
                ON pm.project_id = p.id
                AND pm.user_id = ?
            WHERE p.id = ?
                AND (
                    p.owner_id = ?
                    OR pm.user_id IS NOT NULL
                )`,
            [
                userId,
                userId,
                projectId,
                userId,
            ],
        );
    }

    async isProjectOwner(
        projectId,
        userId,
    ) {
        const project = await this._get(
            `SELECT id
            FROM projects
            WHERE id = ?
                AND owner_id = ?`,
            [
                projectId,
                userId,
            ],
        );

        return Boolean(project);
    }

    async isProjectMember(
        projectId,
        userId,
    ) {
        const member = await this._get(
            `SELECT user_id
            FROM project_members
            WHERE project_id = ?
                AND user_id = ?`,
            [
                projectId,
                userId,
            ],
        );

        return Boolean(member);
    }

    async createProjectInvitation({
        id = crypto.randomUUID(),
        projectId,
        email,
        role = 'EDITOR',
        tokenHash,
        invitedBy,
        expiresAt,
    }) {
        const normalizedEmail =
            email.trim().toLowerCase();

        await this._execute(
            `INSERT INTO project_invitations (
                id,
                project_id,
                email,
                role,
                token_hash,
                invited_by,
                expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                id,
                projectId,
                normalizedEmail,
                role,
                tokenHash,
                invitedBy,
                toMysqlDateTime(
                    expiresAt,
                    this.db,
                ),
            ],
        );

        return this.getProjectInvitation(id);
    }

    async getProjectInvitation(id) {
        return this._get(
            `SELECT
                id,
                project_id,
                email,
                role,
                token_hash,
                invited_by,
                expires_at,
                accepted_at,
                revoked_at,
                created_at
            FROM project_invitations
            WHERE id = ?`,
            [id],
        );
    }

    async getProjectInvitationByTokenHash(
        tokenHash,
    ) {
        return this._get(
            `SELECT
                i.id,
                i.project_id,
                i.email,
                i.role,
                i.token_hash,
                i.invited_by,
                i.expires_at,
                i.accepted_at,
                i.revoked_at,
                i.created_at,
                p.name AS project_name
            FROM project_invitations i
            INNER JOIN projects p
                ON p.id = i.project_id
            WHERE i.token_hash = ?`,
            [tokenHash],
        );
    }

    async getPendingProjectInvitation(
        projectId,
        email,
    ) {
        const normalizedEmail =
            email.trim().toLowerCase();

        return this._get(
            `SELECT *
            FROM project_invitations
            WHERE project_id = ?
                AND email = ?
                AND accepted_at IS NULL
                AND revoked_at IS NULL
                AND expires_at > UTC_TIMESTAMP()
            ORDER BY created_at DESC
            LIMIT 1`,
            [
                projectId,
                normalizedEmail,
            ],
        );
    }

    async revokePendingProjectInvitations(
        projectId,
        email,
    ) {
        const normalizedEmail =
            email.trim().toLowerCase();

        const [result] = await this._execute(
            `UPDATE project_invitations
            SET revoked_at = CURRENT_TIMESTAMP
            WHERE project_id = ?
                AND email = ?
                AND accepted_at IS NULL
                AND revoked_at IS NULL`,
            [
                projectId,
                normalizedEmail,
            ],
        );

        return (
            result.affectedRows ||
            result.changes ||
            0
        );
    }

    async markProjectInvitationAccepted(id) {
        const [result] = await this._execute(
            `UPDATE project_invitations
            SET accepted_at = CURRENT_TIMESTAMP
            WHERE id = ?
                AND accepted_at IS NULL
                AND revoked_at IS NULL`,
            [id],
        );

        return Boolean(
            result &&
            (
                result.affectedRows > 0 ||
                result.changes > 0
            ),
        );
    }

    async addProjectMember({
        projectId,
        userId,
        role = 'EDITOR',
    }) {
        await this._execute(
            `INSERT INTO project_members (
                project_id,
                user_id,
                role
            ) VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE
                role = ?`,
            [
                projectId,
                userId,
                role,
                role,
            ],
        );

        return this.getProjectMember(
            projectId,
            userId,
        );
    }

    async getProjectMember(
        projectId,
        userId,
    ) {
        return this._get(
            `SELECT
                pm.project_id,
                pm.user_id,
                pm.role,
                pm.joined_at,
                u.email,
                u.display_name
            FROM project_members pm
            INNER JOIN users u
                ON u.id = pm.user_id
            WHERE pm.project_id = ?
                AND pm.user_id = ?`,
            [
                projectId,
                userId,
            ],
        );
    }

    async getProjectMembers(projectId) {
        return this._all(
            `SELECT
                u.id,
                u.email,
                u.display_name,
                'OWNER' AS role,
                p.created_at AS joined_at
            FROM projects p
            INNER JOIN users u
                ON u.id = p.owner_id
            WHERE p.id = ?

            UNION ALL

            SELECT
                u.id,
                u.email,
                u.display_name,
                pm.role,
                pm.joined_at
            FROM project_members pm
            INNER JOIN users u
                ON u.id = pm.user_id
            WHERE pm.project_id = ?

            ORDER BY role DESC, joined_at ASC`,
            [
                projectId,
                projectId,
            ],
        );
    }

    async removeProjectMember(
        projectId,
        userId,
    ) {
        const [result] = await this._execute(
            `DELETE FROM project_members
            WHERE project_id = ?
                AND user_id = ?`,
            [
                projectId,
                userId,
            ],
        );

        return Boolean(
            result &&
            (
                result.affectedRows > 0 ||
                result.changes > 0
            ),
        );
    }

    async unassignProjectMemberTasks(
        projectId,
        userId,
    ) {
        const [result] = await this._execute(
            `UPDATE tasks
            SET assigned_to = NULL
            WHERE project_id = ?
                AND assigned_to = ?`,
            [
                projectId,
                userId,
            ],
        );

        return (
            result.affectedRows ||
            result.changes ||
            0
        );
    }
}



module.exports = {
    DEFAULT_COLUMNS,
    KanbanRepository,
};
