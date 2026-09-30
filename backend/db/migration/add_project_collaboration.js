async function up(pool) {
    await pool.execute(`
        CREATE TABLE IF NOT EXISTS project_members (
            project_id VARCHAR(36)
                CHARACTER SET utf8mb4
                COLLATE utf8mb4_unicode_ci
                NOT NULL,
            user_id VARCHAR(36)
                CHARACTER SET utf8mb4
                COLLATE utf8mb4_unicode_ci
                NOT NULL,
            role ENUM('EDITOR')
                NOT NULL
                DEFAULT 'EDITOR',
            joined_at TIMESTAMP
                NOT NULL
                DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (
                project_id,
                user_id
            ),
            CONSTRAINT fk_project_members_project
                FOREIGN KEY (project_id)
                REFERENCES projects(id)
                ON DELETE CASCADE,
            CONSTRAINT fk_project_members_user
                FOREIGN KEY (user_id)
                REFERENCES users(id)
                ON DELETE CASCADE,
            INDEX idx_project_members_user (
                user_id
            )
        )
        ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_unicode_ci
    `);

    await pool.execute(`
        CREATE TABLE IF NOT EXISTS project_invitations (
            id VARCHAR(36)
                CHARACTER SET utf8mb4
                COLLATE utf8mb4_unicode_ci
                NOT NULL,
            project_id VARCHAR(36)
                CHARACTER SET utf8mb4
                COLLATE utf8mb4_unicode_ci
                NOT NULL,
            email VARCHAR(255)
                CHARACTER SET utf8mb4
                COLLATE utf8mb4_unicode_ci
                NOT NULL,
            role ENUM('EDITOR')
                NOT NULL
                DEFAULT 'EDITOR',
            token_hash CHAR(64)
                CHARACTER SET ascii
                COLLATE ascii_bin
                NOT NULL,
            invited_by VARCHAR(36)
                CHARACTER SET utf8mb4
                COLLATE utf8mb4_unicode_ci
                NOT NULL,
            expires_at TIMESTAMP
                NOT NULL,
            accepted_at TIMESTAMP NULL,
            revoked_at TIMESTAMP NULL,
            created_at TIMESTAMP
                NOT NULL
                DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_project_invitation_token (
                token_hash
            ),
            INDEX idx_project_invitation_email (
                email
            ),
            INDEX idx_project_invitation_project (
                project_id
            ),
            CONSTRAINT fk_project_invitations_project
                FOREIGN KEY (project_id)
                REFERENCES projects(id)
                ON DELETE CASCADE,
            CONSTRAINT fk_project_invitations_user
                FOREIGN KEY (invited_by)
                REFERENCES users(id)
                ON DELETE CASCADE
        )
        ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_unicode_ci
    `);
}

async function down(pool) {
    await pool.execute(`
        DROP TABLE IF EXISTS project_invitations
    `);

    await pool.execute(`
        DROP TABLE IF EXISTS project_members
    `);
}

module.exports = {
    up,
    down,
};