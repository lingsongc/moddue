// Academic repository over the local database: saves a Handbook with its timetable, remembers which Handbook this device
// has open, and loads and saves that Handbook's modules and classes. Records live in the shared record store; the open
// Handbook is a device-local preference. Edits apply to the version the editor loaded, so changes made meanwhile elsewhere
// are kept as conflicts rather than silently overwritten.
import { notifyChange, subscribeToChanges } from '../../../data/changeNotifications';
import { createDatabaseConnection, type DatabaseConnection } from '../../../data/sqlite/databaseConnection';
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { loadRecordDocument, projectRecordDocument } from '../../../sync/recordDocument';
import { createRecordDocumentStore, type RecordDocumentStore, type RecordSaveRequest } from '../../../sync/recordDocumentStore';
import { readLocalScope, type RecordScope } from '../../../sync/localRecords';
import type { AcademicRecordType as RecordType, HandbookRecord, ModuleRecord, SlotRecord, TimetableRecord } from '../domain/academicRecords';

export type HandbookDraft = Omit<HandbookRecord, 'schemaVersion' | 'appDataId'>;
export type CurrentHandbook = { handbook: HandbookRecord; timetable: TimetableRecord };
// Timetable setup is complete once the open Handbook has a saved module; removing every module makes it incomplete again.
export type TimetableSetup = 'no-handbook' | 'incomplete' | 'complete';
// Every saved Handbook with its live modules, latest start date first, and which one this device has open.
export type HandbookOverviews = { currentId: string | null; handbooks: { handbook: HandbookRecord; modules: ModuleRecord[] }[] };
// A record with the exact stored version it was read from, which later edits are applied to.
export type Editable<T> = { record: T; context: Uint8Array };
export type SavedTimetable = CurrentHandbook & { modules: Editable<ModuleRecord>[]; slots: Editable<SlotRecord>[] };
export type ModuleSave = { module: Editable<ModuleRecord> | ModuleRecord; slots: (Editable<SlotRecord> | SlotRecord)[]; removedSlots: Editable<SlotRecord>[] };
interface AcademicRepositoryOptions {
  openDatabase?: (name: string) => Promise<Database>;
  // An existing connection to share, so one page never holds two connections to the same database.
  connection?: DatabaseConnection;
}
interface AcademicRepository {
  saveHandbook(draft: HandbookDraft, timetableId: string): Promise<CurrentHandbook>;
  currentHandbook(): Promise<CurrentHandbook | null>;
  loadTimetable(): Promise<SavedTimetable | null>;
  saveModule(save: ModuleSave): Promise<{ module: Editable<ModuleRecord>; slots: Editable<SlotRecord>[] }>;
  deleteModule(module: Editable<ModuleRecord>, slots: Editable<SlotRecord>[]): Promise<void>;
  deleteClass(slot: Editable<SlotRecord>): Promise<void>;
  countHandbooks(): Promise<number>;
  listHandbooks(): Promise<HandbookRecord[]>;
  handbookOverviews(): Promise<HandbookOverviews>;
  switchHandbook(id: string): Promise<void>;
  loadHandbook(id: string): Promise<Editable<HandbookRecord> | null>;
  updateHandbook(handbook: Editable<HandbookRecord>): Promise<void>;
  openLatestHandbook(): Promise<boolean>;
  timetableSetup(): Promise<TimetableSetup>;
  loadSetupDraft(): Promise<unknown>;
  saveSetupDraft(draft: object): Promise<void>;
  clearSetupDraft(): Promise<void>;
  subscribe(listener: () => void): () => void;
  subscribeSaves(listener: () => void): () => void;
  close(): Promise<void>;
}

const changeTopic = 'academic';

export function createAcademicRepository(databaseName: string, options: AcademicRepositoryOptions = {}): AcademicRepository {
  const connection = options.connection
    ?? createDatabaseConnection(() => (options.openDatabase ?? openDefaultDatabase)(databaseName));
  const saveListeners = new Set<() => void>();

  // Tells this page, other tabs and save listeners (automatic sync) about a committed save.
  function saved() {
    notifyChange(databaseName, changeTopic);
    for (const listener of saveListeners) {
      try { listener(); } catch { /* A save listener cannot undo a committed write. */ }
    }
  }

  return {
    // Creates the Handbook and its timetable and opens it; saving the same Handbook again updates its details.
    saveHandbook(draft, timetableId) {
      return connection.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const record: HandbookRecord = { schemaVersion: 1, appDataId: scope.appDataId, ...draft };
        const existing = await store.read('handbook', draft.id);
        const current = await database.transaction(async tx => {
          if (existing) {
            const changed = Object.fromEntries(Object.entries(record)
              .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify((existing.view.record as Record<string, unknown>)[key])));
            if (Object.keys(changed).length) {
              await store.saveAllInTransaction(tx, [{ requestId: crypto.randomUUID(), type: 'handbook', id: draft.id,
                command: { kind: 'change', context: existing.bytes, edit: { kind: 'patch', fields: changed } } }]);
            }
          } else {
            const timetable: TimetableRecord = { schemaVersion: 1, id: timetableId, appDataId: scope.appDataId, handbookId: draft.id };
            await store.saveAllInTransaction(tx, [
              { requestId: `create:handbook:${draft.id}`, type: 'handbook', id: draft.id, command: { kind: 'create', record } },
              { requestId: `create:timetable:${timetableId}`, type: 'timetable', id: timetableId, command: { kind: 'create', record: timetable } },
            ]);
          }
          await openHandbook(tx, scope, draft.id);
          await tx.execute('DELETE FROM handbook_setup_draft WHERE app_data_id=? AND generation=?', [scope.appDataId, scope.generation]);
          return readCurrent(tx, scope);
        });
        saved();
        if (!current) throw new Error('Saved Handbook is missing');
        return current;
      });
    },

    currentHandbook() {
      return connection.run(async database => readCurrent(database, await readLocalScope(database)));
    },

    // The open Handbook's live modules and the live classes in its timetable.
    loadTimetable() {
      return connection.run(async database => {
        const scope = await readLocalScope(database);
        const current = await readCurrent(database, scope);
        if (!current) return null;
        const store = await createRecordDocumentStore(database, scope);
        return {
          ...current,
          modules: await readLive(store, 'module', current.handbook.id),
          slots: await readLive(store, 'slot', current.timetable.id),
        };
      });
    },

    // Saves a module with its classes in one transaction: new records are created, loaded ones get only their changed
    // fields, and removed classes are deleted.
    saveModule({ module, slots, removedSlots }) {
      return connection.run(async database => {
        const store = await createRecordDocumentStore(database, await readLocalScope(database));
        const requests = [
          await writeRequest(store, 'module', module),
          ...await Promise.all(slots.map(slot => writeRequest(store, 'slot', slot))),
          ...removedSlots.map(slot => deleteRequest('slot', slot)),
        ].filter(request => request !== null);
        if (requests.length) {
          await store.saveAll(requests);
          saved();
        }
        const moduleId = recordOf(module).id;
        return {
          module: await readEditable(store, 'module', moduleId),
          slots: await Promise.all(slots.map(slot => readEditable(store, 'slot', recordOf(slot).id))),
        };
      });
    },

    deleteModule(module, slots) {
      return connection.run(async database => {
        const store = await createRecordDocumentStore(database, await readLocalScope(database));
        await store.saveAll([deleteRequest('module', module), ...slots.map(slot => deleteRequest('slot', slot))]);
        saved();
      });
    },

    deleteClass(slot) {
      return connection.run(async database => {
        const store = await createRecordDocumentStore(database, await readLocalScope(database));
        await store.save(deleteRequest('slot', slot));
        saved();
      });
    },

    countHandbooks() {
      return connection.run(async database => {
        const scope = await readLocalScope(database);
        const rows = await database.query(`SELECT COUNT(*) AS count FROM sync_record_views
          WHERE app_data_id=? AND generation=? AND entity_type='handbook' AND deleted=0`, [scope.appDataId, scope.generation]);
        return Number(rows[0]?.count ?? 0);
      });
    },

    listHandbooks() {
      return connection.run(async database => {
        const store = await createRecordDocumentStore(database, await readLocalScope(database));
        return (await store.list('handbook')).filter(view => !view.deleted).map(view => view.record);
      });
    },

    handbookOverviews() {
      return connection.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const handbooks = latestFirst((await store.list('handbook')).filter(view => !view.deleted).map(view => view.record));
        const modules = (await store.list('module')).filter(view => !view.deleted).map(view => view.record);
        return {
          currentId: (await readCurrent(database, scope))?.handbook.id ?? null,
          handbooks: handbooks.map(handbook => ({ handbook, modules: modules.filter(module => module.handbookId === handbook.id) })),
        };
      });
    },

    // Opens another saved Handbook on this device. Which Handbook is open is never synced, so nothing is sent to Drive.
    switchHandbook(id) {
      return connection.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const target = await store.read('handbook', id);
        if (!target || target.view.deleted) throw new Error('Handbook is missing');
        await database.transaction(tx => openHandbook(tx, scope, id));
        notifyChange(databaseName, changeTopic);
      });
    },

    loadHandbook(id) {
      return connection.run(async database => {
        const store = await createRecordDocumentStore(database, await readLocalScope(database));
        const read = await store.read('handbook', id);
        return read && !read.view.deleted ? { record: read.view.record, context: read.bytes } : null;
      });
    },

    // Saves the fields that differ from the version the edit started from, so edits from other devices meanwhile are kept.
    updateHandbook(handbook) {
      return connection.run(async database => {
        const store = await createRecordDocumentStore(database, await readLocalScope(database));
        const request = await writeRequest(store, 'handbook', handbook);
        if (!request) return;
        await store.save(request);
        saved();
      });
    },

    // A device with Handbooks but none open, such as one that joined a synced dataset, opens the one with the latest start
    // date. Reports whether a Handbook is open afterwards.
    openLatestHandbook() {
      return connection.run(async database => {
        const scope = await readLocalScope(database);
        if (await readCurrent(database, scope)) return true;
        const store = await createRecordDocumentStore(database, scope);
        const [latest] = latestFirst((await store.list('handbook')).filter(view => !view.deleted).map(view => view.record));
        if (!latest) return false;
        await database.transaction(tx => openHandbook(tx, scope, latest.id));
        notifyChange(databaseName, changeTopic);
        return true;
      });
    },

    timetableSetup() {
      return connection.run(async database => {
        const scope = await readLocalScope(database);
        const current = await readCurrent(database, scope);
        if (!current) return 'no-handbook';
        const rows = await database.query(`SELECT COUNT(*) AS count FROM sync_record_views
          WHERE app_data_id=? AND generation=? AND entity_type='module' AND parent_id=? AND deleted=0`,
          [scope.appDataId, scope.generation, current.handbook.id]);
        return Number(rows[0]?.count ?? 0) > 0 ? 'complete' : 'incomplete';
      });
    },

    // This device's unfinished Handbook setup, kept apart from records and never synced. Saving the Handbook removes it.
    loadSetupDraft() {
      return connection.run(async database => {
        const scope = await readLocalScope(database);
        const [row] = await database.query('SELECT draft_json FROM handbook_setup_draft WHERE app_data_id=? AND generation=?',
          [scope.appDataId, scope.generation]);
        if (!row) return null;
        try { return JSON.parse(String(row.draft_json)) as unknown; } catch { return null; }
      });
    },

    saveSetupDraft(draft) {
      return connection.run(async database => {
        const scope = await readLocalScope(database);
        await database.execute(`INSERT INTO handbook_setup_draft VALUES (?, ?, ?)
          ON CONFLICT(app_data_id, generation) DO UPDATE SET draft_json=excluded.draft_json`, [scope.appDataId, scope.generation, JSON.stringify(draft)]);
      });
    },

    clearSetupDraft() {
      return connection.run(async database => {
        const scope = await readLocalScope(database);
        await database.execute('DELETE FROM handbook_setup_draft WHERE app_data_id=? AND generation=?', [scope.appDataId, scope.generation]);
      });
    },

    subscribe(listener) {
      return subscribeToChanges(databaseName, listener);
    },

    subscribeSaves(listener) {
      saveListeners.add(listener);
      return () => { saveListeners.delete(listener); };
    },

    close() {
      return connection.close();
    },
  };
}

function recordOf<T>(value: Editable<T> | T): T {
  return value !== null && typeof value === 'object' && 'context' in value ? (value as Editable<T>).record : value as T;
}

async function readLive<T extends 'module' | 'slot'>(store: RecordDocumentStore, type: T, parentId: string) {
  const views = (await store.list(type, parentId)).filter(view => !view.deleted);
  return Promise.all(views.map(view => readEditable(store, type, view.record.id)));
}

async function readEditable<T extends 'module' | 'slot'>(store: RecordDocumentStore, type: T, id: string) {
  const read = await store.read(type, id);
  if (!read) throw new Error('Saved record is missing');
  return { record: read.view.record, context: read.bytes } as Editable<T extends 'module' ? ModuleRecord : SlotRecord>;
}

// A create for a new record, or a patch of the fields that differ from the loaded version. A record that was created by an
// earlier attempt whose result never arrived is patched from its stored version instead of created twice.
async function writeRequest(store: RecordDocumentStore, type: RecordType, value: Editable<unknown> | object): Promise<RecordSaveRequest | null> {
  const record = recordOf(value) as Record<string, unknown> & { id: string };
  const context = 'context' in value ? (value as Editable<unknown>).context : (await store.read(type, record.id))?.bytes;
  if (!context) return { requestId: `create:${type}:${record.id}`, type, id: record.id, command: { kind: 'create', record } as never };
  const shown = projectRecordDocument(type, loadRecordDocument(type, context)).record as Record<string, unknown>;
  const fields = Object.fromEntries(Object.entries(record).filter(([key, item]) => JSON.stringify(item) !== JSON.stringify(shown[key])));
  if (!Object.keys(fields).length) return null;
  return { requestId: crypto.randomUUID(), type, id: record.id, command: { kind: 'change', context, edit: { kind: 'patch', fields } } };
}

function deleteRequest(type: RecordType, value: Editable<{ id: string }>): RecordSaveRequest {
  return { requestId: crypto.randomUUID(), type, id: value.record.id, command: { kind: 'change', context: value.context, edit: { kind: 'delete' } } };
}

// Latest start date first; Handbooks without dates come last, then by name.
function latestFirst(handbooks: HandbookRecord[]): HandbookRecord[] {
  return [...handbooks].sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? '') || a.name.localeCompare(b.name));
}

async function openHandbook(tx: SqlExecutor, scope: RecordScope, handbookId: string): Promise<void> {
  await tx.execute(`INSERT INTO current_handbook VALUES (?, ?, ?)
    ON CONFLICT(app_data_id, generation) DO UPDATE SET handbook_id=excluded.handbook_id`, [scope.appDataId, scope.generation, handbookId]);
}

// The open Handbook and its timetable, read from query rows; a deleted or missing Handbook counts as none open.
async function readCurrent(executor: SqlExecutor, scope: RecordScope): Promise<CurrentHandbook | null> {
  const partition = [scope.appDataId, scope.generation];
  const [handbook] = await executor.query(`SELECT v.record_json FROM current_handbook c JOIN sync_record_views v
    ON v.app_data_id=c.app_data_id AND v.generation=c.generation AND v.entity_type='handbook' AND v.entity_id=c.handbook_id
    WHERE c.app_data_id=? AND c.generation=? AND v.deleted=0`, partition);
  if (!handbook) return null;
  const record = JSON.parse(String(handbook.record_json)) as HandbookRecord;
  const [timetable] = await executor.query(`SELECT record_json FROM sync_record_views
    WHERE app_data_id=? AND generation=? AND entity_type='timetable' AND parent_id=? AND deleted=0 ORDER BY entity_id LIMIT 1`, [...partition, record.id]);
  return timetable ? { handbook: record, timetable: JSON.parse(String(timetable.record_json)) as TimetableRecord } : null;
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const module = await import('../../../data/sqlite/openDatabase');
  return module.openDatabase(name);
}
