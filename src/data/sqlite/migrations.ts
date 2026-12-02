import type { Database } from './sqlTypes';

export interface Migration {
  version: number;
  statements: readonly string[];
}

// Until the first public release the schema stays at version 1 and is edited in place, so after
// changing it delete local development databases (clear site data, or reinstall the app).
// From the first release on, every change is a new numbered migration that preserves saved data.
export const schemaMigrations: readonly Migration[] = [
  {
    version: 1,
    statements: [
      // One row: the local dataset ID that every record's appDataId refers to.
      'CREATE TABLE app_data (id TEXT PRIMARY KEY NOT NULL)',
      'INSERT INTO app_data (id) VALUES (lower(hex(randomblob(16))))',
      // Columns follow docs/schemas/task.schema.json; the deadline is split into its four parts.
      `CREATE TABLE tasks (
        id TEXT PRIMARY KEY NOT NULL,
        app_data_id TEXT NOT NULL,
        module_id TEXT,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'ongoing', 'done')),
        deadline_instant TEXT,
        deadline_timezone TEXT,
        deadline_date TEXT,
        deadline_time TEXT,
        created_at TEXT NOT NULL
      )`,
      'CREATE INDEX tasks_deadline_instant ON tasks (deadline_instant)',
      `CREATE TABLE pending_operations (
        id TEXT PRIMARY KEY NOT NULL,
        type TEXT NOT NULL,
        task_json TEXT NOT NULL
      )`,
    ],
  },
];
export async function migrateDatabase(db: Database, migrations: readonly Migration[] = schemaMigrations): Promise<void> {
  validateMigrations(migrations);
  await db.transaction(async (tx) => {
    const rows = await tx.query('PRAGMA user_version');
    const currentVersion = rows[0]?.user_version;
    if (!Number.isSafeInteger(currentVersion) || (currentVersion as number) < 0) {
      throw new Error('SQLite returned an invalid user_version');
    }

    const installedVersion = currentVersion as number;
    const latestVersion = migrations.at(-1)?.version ?? 0;
    if (installedVersion > latestVersion) {
      throw new Error(`Database schema version ${installedVersion} is newer than supported version ${latestVersion}`);
    }

    for (const migration of migrations) {
      if (migration.version <= installedVersion) continue;
      for (const statement of migration.statements) {
        await tx.execute(statement);
      }
      await tx.execute(`PRAGMA user_version = ${migration.version}`);
    }
  });
}

function validateMigrations(migrations: readonly Migration[]): void {
  for (let index = 0; index < migrations.length; index += 1) {
    const migration = migrations[index];
    if (!Number.isSafeInteger(migration.version) || migration.version !== index + 1) {
      throw new Error('Migrations must have positive, contiguous, ordered versions starting at 1');
    }
    if (!Array.isArray(migration.statements) || migration.statements.some((statement) => typeof statement !== 'string' || !statement.trim())) {
      throw new Error(`Migration ${migration.version} has an invalid statement list`);
    }
  }
}
