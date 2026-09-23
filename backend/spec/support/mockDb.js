const crypto = require('node:crypto');
class MockMySQLPool {
    constructor() {
        this.tables = new Map();
        this.reset();
    }

    reset() {
        this.tables.clear();
        this.tables.set('users', []);
        this.tables.set('projects', []);
        this.tables.set('columns', []);
        this.tables.set('tasks', []);
        this.tables.set('schema_migrations', []);
    }

    async query(sql, params = []) {
        return this.execute(sql, params);
    }

    async execute(sql, params = []) {
        const trimmed = sql.trim();

        // CREATE TABLE
        const createMatch = trimmed.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([a-zA-Z0-9_]+)`?/i);
        if (createMatch) {
            const tableName = createMatch[1];
            if (!this.tables.has(tableName)) {
                this.tables.set(tableName, []);
            }
            return [{ affectedRows: 0 }];
        }

        // DROP TABLE
        const dropMatch = trimmed.match(/DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?`?([a-zA-Z0-9_]+)`?/i);
        if (dropMatch) {
            const tableName = dropMatch[1];
            this.tables.delete(tableName);
            return [{ affectedRows: 0 }];
        }

        // INSERT INTO
        const insertMatch = trimmed.match(/INSERT\s+INTO\s+`?([a-zA-Z0-9_]+)`?\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i);
        if (insertMatch) {
            const tableName = insertMatch[1];
            const cols = insertMatch[2].split(',').map(c => c.trim().replace(/`/g, ''));
            const table = this.tables.get(tableName);
            if (!table) {
                throw new Error(`Table ${tableName} doesn't exist`);
            }

            const row = {};
            cols.forEach((col, idx) => {
                row[col] = params[idx] !== undefined ? params[idx] : null;
            });
            if (!row.created_at) row.created_at = new Date().toISOString();
            if (!row.updated_at) row.updated_at = new Date().toISOString();

            // Foreign key validations
            if (tableName === 'projects') {
                const users = this.tables.get('users') || [];
                if (!users.some(u => u.id === row.owner_id)) {
                    throw new Error(`Cannot add or update a child row: a foreign key constraint fails (\`projects\`, CONSTRAINT \`fk_projects_owner\` FOREIGN KEY (\`owner_id\`) REFERENCES \`users\` (\`id\`))`);
                }
            } else if (tableName === 'columns') {
                const projects = this.tables.get('projects') || [];
                if (!projects.some(p => p.id === row.project_id)) {
                    throw new Error(`Cannot add or update a child row: a foreign key constraint fails (\`columns\`, CONSTRAINT \`fk_columns_project\` FOREIGN KEY (\`project_id\`) REFERENCES \`projects\` (\`id\`))`);
                }
            } else if (tableName === 'tasks') {
                const columns = this.tables.get('columns') || [];
                const projects = this.tables.get('projects') || [];
                if (!columns.some(c => c.id === row.column_id)) {
                    throw new Error(`Cannot add or update a child row: a foreign key constraint fails (\`tasks\`, CONSTRAINT \`fk_tasks_column\` FOREIGN KEY (\`column_id\`) REFERENCES \`columns\` (\`id\`))`);
                }
                if (!projects.some(p => p.id === row.project_id)) {
                    throw new Error(`Cannot add or update a child row: a foreign key constraint fails (\`tasks\`, CONSTRAINT \`fk_tasks_project\` FOREIGN KEY (\`project_id\`) REFERENCES \`projects\` (\`id\`))`);
                }
                if (row.assigned_to) {
                    const users = this.tables.get('users') || [];
                    if (!users.some(u => u.id === row.assigned_to)) {
                        throw new Error(`Cannot add or update a child row: a foreign key constraint fails (\`tasks\`, CONSTRAINT \`fk_tasks_assigned_to\` FOREIGN KEY (\`assigned_to\`) REFERENCES \`users\` (\`id\`))`);
                    }
                }
            }

            table.push(row);
            return [{ affectedRows: 1 }];
        }

        // ALTER TABLE
        const alterMatch = trimmed.match(/ALTER\s+TABLE\s+`?([a-zA-Z0-9_]+)`?/i);
        if (alterMatch) {
            return [{ affectedRows: 0 }];
        }

        // DELETE FROM
        const deleteMatch = trimmed.match(/DELETE\s+FROM\s+`?([a-zA-Z0-9_]+)`?(?:\s+WHERE\s+(.+))?/i);
        if (deleteMatch) {
            const tableName = deleteMatch[1];
            const whereClause = deleteMatch[2];
            const table = this.tables.get(tableName);
            if (!table) {
                throw new Error(`Table ${tableName} doesn't exist`);
            }

            if (!whereClause) {
                const count = table.length;
                table.length = 0;
                return [{ affectedRows: count }];
            }

            const eqMatch = whereClause.match(/`?([a-zA-Z0-9_]+)`?\s*=\s*\?/i);
            if (eqMatch) {
                const col = eqMatch[1];
                const val = params[0];
                const initialCount = table.length;
                const toDelete = table.filter(r => r[col] === val);

                this.tables.set(tableName, table.filter(r => r[col] !== val));
                const affected = initialCount - this.tables.get(tableName).length;

                if (tableName === 'users' && affected > 0) {
                    for (const u of toDelete) {
                        const projects = this.tables.get('projects') || [];
                        const userProjects = projects.filter(p => p.owner_id === u.id);
                        for (const p of userProjects) {
                            await this.execute('DELETE FROM projects WHERE id = ?', [p.id]);
                        }
                    }
                } else if (tableName === 'projects' && affected > 0) {
                    for (const p of toDelete) {
                        const columns = this.tables.get('columns') || [];
                        const projColumns = columns.filter(c => c.project_id === p.id);
                        for (const c of projColumns) {
                            await this.execute('DELETE FROM columns WHERE id = ?', [c.id]);
                        }
                        const tasks = this.tables.get('tasks') || [];
                        this.tables.set('tasks', tasks.filter(t => t.project_id !== p.id));
                    }
                } else if (tableName === 'columns' && affected > 0) {
                    for (const c of toDelete) {
                        const tasks = this.tables.get('tasks') || [];
                        this.tables.set('tasks', tasks.filter(t => t.column_id !== c.id));
                    }
                }

                return [{ affectedRows: affected }];
            }
        }

        // UPDATE
        const updateMatch = trimmed.match(/UPDATE\s+`?([a-zA-Z0-9_]+)`?\s+SET\s+(.+?)(?:\s+WHERE\s+(.+))?$/i);
        if (updateMatch) {
            const tableName = updateMatch[1];
            const setClause = updateMatch[2];
            const whereClause = updateMatch[3];
            const table = this.tables.get(tableName);
            if (!table) {
                throw new Error(`Table ${tableName} doesn't exist`);
            }

            const setPairs = setClause.split(',').map(s => s.trim());
            const numSetParams = setPairs.length;
            const setParams = params.slice(0, numSetParams);
            const whereParams = params.slice(numSetParams);

            let affected = 0;
            for (const row of table) {
                let matches = true;
                if (whereClause) {
                    const conditions = whereClause.split(/\s+AND\s+/i);
                    let paramIndex = 0;
                    for (const condition of conditions) {
                        const eqMatch = condition.match(/`?([a-zA-Z0-9_]+)`?\s*=\s*\?/i);
                        if (eqMatch) {
                            const col = eqMatch[1];
                            const val = whereParams[paramIndex++];
                            if (String(row[col]) !== String(val)) {
                                matches = false;
                                break;
                            }
                        }
                    }
                }

                if (matches) {
                    setPairs.forEach((pair, idx) => {
                        const colMatch = pair.match(/`?([a-zA-Z0-9_]+)`?\s*=\s*\?/i);
                        if (colMatch) {
                            const colName = colMatch[1];
                            row[colName] = setParams[idx];
                        }
                    });
                    if (tableName === 'tasks' && row.assigned_to) {
                        const users = this.tables.get('users') || [];
                        if (!users.some(u => u.id === row.assigned_to)) {
                            throw new Error(`Cannot add or update a child row: a foreign key constraint fails (\`tasks\`, CONSTRAINT \`fk_tasks_assigned_to\` FOREIGN KEY (\`assigned_to\`) REFERENCES \`users\` (\`id\`))`);
                        }
                    }
                    row.updated_at = new Date().toISOString();
                    affected++;
                }
            }

            return [{ affectedRows: affected }];
        }

        // SELECT
        const selectMatch = trimmed.match(/SELECT\s+(.+?)\s+FROM\s+`?([a-zA-Z0-9_]+)`?(?:\s+WHERE\s+(.+?))?(?:\s+ORDER\s+BY\s+(.+))?$/i);
        if (selectMatch) {
            const cols = selectMatch[1];
            const tableName = selectMatch[2];
            const whereClause = selectMatch[3];
            const orderClause = selectMatch[4];

            const table = this.tables.get(tableName);
            if (!table) {
                throw new Error(`Table ${tableName} doesn't exist`);
            }

            let results = [...table];

            if (whereClause) {
                const conditions = whereClause.split(/\s+AND\s+/i);
                let paramIndex = 0;
                for (const condition of conditions) {
                    const dateMatch = condition.match(/DATE\(`?([a-zA-Z0-9_]+)`?\)\s*=\s*DATE\(\?\)/i);
                    const eqMatch = condition.match(/`?([a-zA-Z0-9_]+)`?\s*=\s*\?/i);

                    if (dateMatch) {
                        const col = dateMatch[1];
                        const val = params[paramIndex++];
                        results = results.filter(r => {
                            if (!r[col] || !val) return false;
                            const d1 = new Date(r[col]).toISOString().slice(0, 10);
                            const d2 = new Date(val).toISOString().slice(0, 10);
                            return d1 === d2;
                        });
                    } else if (eqMatch) {
                        const col = eqMatch[1];
                        const val = params[paramIndex++];
                        results = results.filter(r => String(r[col]) === String(val));
                    }
                }
            }

            if (orderClause) {
                const isAsc = !/DESC/i.test(orderClause);
                const orderCol = orderClause.split(/\s+/)[0].replace(/`/g, '');
                results.sort((a, b) => {
                    const valA = a[orderCol];
                    const valB = b[orderCol];
                    if (valA < valB) return isAsc ? -1 : 1;
                    if (valA > valB) return isAsc ? 1 : -1;
                    return 0;
                });
            }

            return [results];
        }

        return [[], []];
    }
}

module.exports = {
    MockMySQLPool,
};
