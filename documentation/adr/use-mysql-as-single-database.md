# ADR: Use MySQL as the Single Application Database

## Status

Accepted

## Date

2026-09-15

## Context

The legacy application supported two persistence implementations: SQLite and MySQL.

The database implementation was selected at runtime according to the presence of the `MYSQL_HOST` environment variable. When this variable was missing, the application automatically used SQLite.

This behavior created several problems:

- Different environments could use different database systems.
- Development and production behavior could be inconsistent.
- Database schema changes had to support two implementations.
- New relational features increased the complexity of maintaining both databases.
- User, project, column and task relationships require consistent foreign-key constraints.
- A local SQLite file cannot be shared between multiple application instances.

SQLite remains appropriate for small standalone applications, local prototypes and tests. However, the application is evolving into a multi-user Kanban platform with authentication and relational data.

## Decision

MySQL will become the single database used by the application.

The runtime database selection between SQLite and MySQL will be removed. The persistence entry point will always export the MySQL implementation.

Database schema changes will be managed through versioned migrations.

The existing SQLite `todo_items` data will be transferred to MySQL with a one-time migration script.

The migration will:

- Read the existing SQLite database in read-only mode.
- Preserve each Todo item identifier.
- Convert the SQLite completed value to a MySQL boolean value.
- Insert the items into the MySQL `todo_items` table.
- Ignore identifiers that already exist in MySQL.
- Execute MySQL writes inside a transaction.
- Keep the original SQLite database as a backup.
- Report the number of imported and skipped rows.

The SQLite database will not be deleted automatically.

## Considered Options

### Keep SQLite and MySQL

This option would preserve compatibility with the legacy architecture.

It was rejected because every schema change and persistence feature would need to be implemented and tested twice. It would also allow development and production environments to behave differently.

### Keep SQLite only

This option would provide simple local setup and file-based storage.

It was rejected because the target application requires shared multi-user data, concurrent access, foreign-key relationships and deployment through a dedicated database service.

### Keep MySQL only

This option provides one persistence model for every environment and supports the relational requirements of users, projects, columns and tasks.

It requires developers to install or access a MySQL server, but it reduces long-term architectural complexity.

## Consequences

### Positive Consequences

- The application has one database implementation.
- Development and production use the same database engine.
- Schema migrations have one target.
- Foreign keys can protect relationships between users, projects and tasks.
- Multiple backend instances can access the same database.
- Database configuration is explicit through environment variables.

### Negative Consequences

- Local development requires a running MySQL server.
- Database credentials must be configured securely.
- Existing SQLite data requires a migration.
- MySQL availability becomes required for application startup.
- The team must maintain backups and database migrations.

## Migration Strategy

The migration will be performed after the MySQL schema migrations have created the destination tables.

Before running the migration:

1. Back up the SQLite database file.
2. Back up the MySQL database.
3. Stop application writes.
4. Run the MySQL schema migrations.
5. Run the SQLite-to-MySQL migration script.
6. Compare source and destination data.
7. Test the application with MySQL.
8. Keep the SQLite backup until the migration is validated.

The migration script is idempotent. Running it again will not create duplicate rows because Todo item identifiers are preserved and duplicate identifiers are ignored.

## Rollback Strategy

If validation fails:

1. Stop the application.
2. Roll back the imported MySQL data or restore the MySQL backup.
3. Restore the previous application configuration.
4. Re-enable the SQLite persistence implementation.
5. Investigate and correct the migration before retrying.

The original SQLite database remains unchanged during the migration and can be used as the source for another attempt.