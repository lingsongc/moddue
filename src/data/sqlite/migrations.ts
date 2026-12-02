import type { Database } from './sqlTypes';

export interface Migration {
  version: number;
  statements: readonly string[];
}

export const prototypeMigrations: readonly Migration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE tasks (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE pending_operations (
        id TEXT PRIMARY KEY NOT NULL,
        type TEXT NOT NULL,
        task_json TEXT NOT NULL
      )`,
      `CREATE TABLE local_metadata (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      )`,
    ],
  },
  {
    // local_metadata only held the marker of a one-time import that no longer exists. Installed
    // databases already ran version 1, so the table is dropped here instead of editing that migration.
    version: 2,
    statements: ['DROP TABLE local_metadata'],
  },
];

export async function migrateDatabase(db: Database, migrations: readonly Migration[] = prototypeMigrations): Promise<void> {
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
