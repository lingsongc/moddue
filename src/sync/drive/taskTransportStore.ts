import type { Database, SqlExecutor } from '../../data/sqlite/sqlTypes';
import { canonicalTaskValue, IncompatibleTaskRootsError } from '../taskDocument';
import type { TaskDocumentStore } from '../taskDocumentStore';
import type { DriveFile, DriveScope } from './driveTransport';
import type { ValidatedTaskSnapshot } from './taskSnapshot';

export type Progress = {
  phase: 'listing' | 'changes'; baseline: string; token: string | null;
  page?: { files: DriveFile[]; index: number; after: Omit<Progress, 'page'>; final: boolean };
};
export type Publication = { fileId: string; taskId: string; token: string; body: string };
export type Classification = 'downloaded' | 'accepted' | 'ignored' | 'invalid' | 'unsupported' | 'oversize' | 'unavailable' | 'incompatible';
export type InboxEntry = { body: string | null; classification: Classification };

export async function createTaskTransportStore(database: Database, tasks: TaskDocumentStore, input: DriveScope) {
  const scope = { ...input }, partition = [scope.accountSub, scope.appDataId, scope.generation];
  const session = crypto.randomUUID();
  if (!scope.accountSub?.trim() || !scope.appDataId?.trim() || !Number.isSafeInteger(scope.generation) || scope.generation < 1) throw new Error('Invalid transport binding');
  await database.transaction(async tx => {
    for (const sql of tables) await tx.execute(sql);
    const rows = await tx.query('SELECT id,generation FROM app_data');
    if (rows.length !== 1 || rows[0].id !== scope.appDataId || rows[0].generation !== scope.generation) throw new Error('Transport dataset does not match the local workspace');
    const [binding] = await tx.query('SELECT account_sub FROM drive_task_bindings WHERE app_data_id=? AND generation=?', [scope.appDataId, scope.generation]);
    if (binding && binding.account_sub !== scope.accountSub) throw new Error('This local workspace is already bound to another account');
    await tx.execute(`INSERT INTO drive_task_bindings VALUES (?,?,?,?,NULL)
      ON CONFLICT(app_data_id,generation) DO UPDATE SET session_id=excluded.session_id`,
    [scope.appDataId, scope.generation, scope.accountSub, session]);
  });

  async function guard(tx: SqlExecutor): Promise<void> {
    const [row] = await tx.query('SELECT account_sub,session_id FROM drive_task_bindings WHERE app_data_id=? AND generation=?', [scope.appDataId, scope.generation]);
    const [active] = await tx.query('SELECT id,generation FROM app_data');
    if (row?.account_sub !== scope.accountSub || row.session_id !== session
      || active?.id !== scope.appDataId || active.generation !== scope.generation) throw new Error('Transport session is no longer active');
  }
  async function state(tx: SqlExecutor): Promise<Progress | null> {
    const [row] = await tx.query('SELECT progress_json FROM drive_task_bindings WHERE app_data_id=? AND generation=?', [scope.appDataId, scope.generation]);
    return row?.progress_json ? JSON.parse(String(row.progress_json)) as Progress : null;
  }
  async function replace(tx: SqlExecutor, expected: Progress | null, next: Progress): Promise<void> {
    if (canonicalTaskValue(await state(tx)) !== canonicalTaskValue(expected)) throw new Error('Transport discovery progress changed');
    await tx.execute('UPDATE drive_task_bindings SET progress_json=? WHERE app_data_id=? AND generation=?', [JSON.stringify(next), scope.appDataId, scope.generation]);
  }

  return {
    async guard() { await database.transaction(guard); },
    async disconnect() {
      await database.execute('UPDATE drive_task_bindings SET session_id=NULL WHERE app_data_id=? AND generation=? AND session_id=?', [scope.appDataId, scope.generation, session]);
    },
    progress() { return database.transaction(async tx => { await guard(tx); return state(tx); }); },
    setProgress(expected: Progress | null, next: Progress) {
      return database.transaction(async tx => { await guard(tx); await replace(tx, expected, next); });
    },
    publications(): Promise<Publication[]> {
      return database.transaction(async tx => {
        await guard(tx);
        const rows = await tx.query('SELECT file_id,task_id,token,body FROM drive_task_publications WHERE account_sub=? AND app_data_id=? AND generation=? AND published=0 ORDER BY file_id', partition);
        return rows.map(row => ({ fileId: String(row.file_id), taskId: String(row.task_id), token: String(row.token), body: String(row.body) }));
      });
    },
    freeze(publication: Publication) {
      return database.transaction(async tx => {
        await guard(tx);
        const [pending] = await tx.query('SELECT token FROM sync_task_uploads WHERE app_data_id=? AND generation=? AND task_id=?', [scope.appDataId, scope.generation, publication.taskId]);
        if (pending?.token !== publication.token) return;
        await tx.execute('INSERT OR IGNORE INTO drive_task_publications VALUES (?,?,?,?,?,?,?,0)',
          [...partition, publication.fileId, publication.taskId, publication.token, publication.body]);
      });
    },
    published(publication: Publication) {
      return database.transaction(async tx => {
        await guard(tx);
        await tx.execute('UPDATE drive_task_publications SET published=1 WHERE account_sub=? AND app_data_id=? AND generation=? AND file_id=?', [...partition, publication.fileId]);
        await tasks.acknowledgeInTransaction(tx, publication.taskId, publication.token);
      });
    },
    async entry(fileId: string): Promise<InboxEntry | null> {
      return database.transaction(async tx => {
        await guard(tx);
        const [row] = await tx.query('SELECT body,classification FROM drive_task_inbox WHERE account_sub=? AND app_data_id=? AND generation=? AND file_id=?', [...partition, fileId]);
        return row ? { body: row.body === null ? null : String(row.body), classification: row.classification as Classification } : null;
      });
    },
    stage(fileId: string, entry: InboxEntry) {
      return database.transaction(async tx => {
        await guard(tx);
        await tx.execute('INSERT OR IGNORE INTO drive_task_inbox VALUES (?,?,?,?,?,?)', [...partition, fileId, entry.body, entry.classification]);
      });
    },
    apply(progress: Progress, entry: InboxEntry, snapshot?: ValidatedTaskSnapshot) {
      return database.transaction(async tx => {
        await guard(tx);
        if (!progress.page) throw new Error('No durable discovery page');
        const fileId = progress.page.files[progress.page.index].id;
        let classification = entry.classification, changed = false;
        if (snapshot) {
          try {
            const [before] = await tx.query('SELECT heads_json FROM sync_task_views WHERE app_data_id=? AND generation=? AND task_id=?', [scope.appDataId, scope.generation, snapshot.taskId]);
            const view = await tasks.receive(tx, snapshot.taskId, snapshot.bytes, scope);
            changed = before?.heads_json !== JSON.stringify(view.heads);
            classification = 'accepted';
          } catch (error) {
            if (!(error instanceof IncompatibleTaskRootsError)) throw error;
            classification = 'incompatible';
          }
        }
        await tx.execute('UPDATE drive_task_inbox SET classification=? WHERE account_sub=? AND app_data_id=? AND generation=? AND file_id=?', [classification, ...partition, fileId]);
        const index = progress.page.index + 1;
        const next: Progress = index === progress.page.files.length ? progress.page.after : { ...progress, page: { ...progress.page, index } };
        await replace(tx, progress, next);
        return changed;
      });
    },
    async attention() {
      return database.transaction(async tx => {
        await guard(tx);
        const [row] = await tx.query("SELECT COUNT(*) AS n FROM drive_task_inbox WHERE account_sub=? AND app_data_id=? AND generation=? AND classification NOT IN ('accepted','ignored','downloaded')", partition);
        return Number(row.n);
      });
    },
  };
}

const tables = [
  `CREATE TABLE IF NOT EXISTS drive_task_bindings (app_data_id TEXT NOT NULL,generation INTEGER NOT NULL,
    account_sub TEXT NOT NULL,session_id TEXT,progress_json TEXT,PRIMARY KEY(app_data_id,generation))`,
  `CREATE TABLE IF NOT EXISTS drive_task_publications (account_sub TEXT NOT NULL,app_data_id TEXT NOT NULL,generation INTEGER NOT NULL,
    file_id TEXT NOT NULL,task_id TEXT NOT NULL,token TEXT NOT NULL,body TEXT NOT NULL,published INTEGER NOT NULL,
    PRIMARY KEY(account_sub,app_data_id,generation,file_id),UNIQUE(account_sub,app_data_id,generation,task_id,token))`,
  `CREATE TABLE IF NOT EXISTS drive_task_inbox (account_sub TEXT NOT NULL,app_data_id TEXT NOT NULL,generation INTEGER NOT NULL,
    file_id TEXT NOT NULL,body TEXT,classification TEXT NOT NULL,PRIMARY KEY(account_sub,app_data_id,generation,file_id))`,
];
