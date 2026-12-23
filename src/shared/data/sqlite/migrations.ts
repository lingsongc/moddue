// Numbered schema migrations and the runner that applies them in one transaction.
import type { Database } from './sqlTypes';
import { driveTransportTables } from '../../sync/drive/driveTransportSchema';
import { noteTables } from '../../sync/notes/noteTables';
import { recordDocumentTables } from '../../sync/recordDocumentSchema';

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
      'CREATE TABLE app_data (id TEXT PRIMARY KEY NOT NULL, generation INTEGER NOT NULL CHECK (generation >= 1))',
      'INSERT INTO app_data (id, generation) VALUES (lower(hex(randomblob(16))), 1)',
      ...driveTransportTables,
      ...recordDocumentTables,
      ...noteTables,
      // Device-local, never synced: which file contents are stored on this device, keyed by content alone because the
      // stored contents are shared by every dataset on the device.
      `CREATE TABLE attachment_contents (
        content_ref TEXT PRIMARY KEY NOT NULL, byte_size INTEGER NOT NULL CHECK (byte_size >= 0), sha256 TEXT NOT NULL,
        last_opened_at INTEGER NOT NULL DEFAULT 0
      )`,
      // Device-local, never synced: the files and folders this device keeps available offline in a dataset. A 'folder'
      // is a module's ID, or '' for General; a 'note-folder' is a folder inside one.
      `CREATE TABLE available_offline (
        app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('file', 'folder', 'note-folder')),
        target_id TEXT NOT NULL, PRIMARY KEY (app_data_id, generation, kind, target_id)
      )`,
      // Device-local, never synced: each file content's upload to Drive in a dataset. No row means waiting to upload.
      `CREATE TABLE attachment_uploads (
        app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, content_ref TEXT NOT NULL,
        drive_file_id TEXT, session_url TEXT, state TEXT NOT NULL CHECK (state IN ('uploading', 'failed', 'done')),
        failure TEXT CHECK (failure IN ('quota', 'denied', 'damaged')),
        PRIMARY KEY (app_data_id, generation, content_ref)
      )`,
      // Device-local, never synced: the Handbook this device has open in each dataset.
      `CREATE TABLE current_handbook (
        app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, handbook_id TEXT NOT NULL,
        PRIMARY KEY(app_data_id, generation)
      )`,
      // Device-local, never synced: this device's unfinished Handbook setup in each dataset, as JSON.
      `CREATE TABLE handbook_setup_draft (
        app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, draft_json TEXT NOT NULL,
        PRIMARY KEY(app_data_id, generation)
      )`,
      `CREATE TABLE task_save_confirmations (
        app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, request_id TEXT NOT NULL,
        PRIMARY KEY(app_data_id, generation, request_id)
      )`,
      // At most one row: the Google account remembered on this device. Access tokens are never stored.
      `CREATE TABLE connected_google_account (
        id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
        account_sub TEXT NOT NULL CHECK (length(account_sub) > 0), email TEXT NOT NULL
      )`,
      // Per account: the cloud dataset this device syncs with and the claim file that decides it.
      `CREATE TABLE cloud_datasets (
        account_sub TEXT PRIMARY KEY NOT NULL CHECK (length(account_sub) > 0),
        app_data_id TEXT NOT NULL, generation INTEGER NOT NULL CHECK (generation >= 1),
        claim_file_id TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('claiming', 'bound'))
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
    if (migration.statements.some((statement) => !statement.trim())) {
      throw new Error(`Migration ${migration.version} has an invalid statement list`);
    }
  }
}
