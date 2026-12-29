// Shared sync tables for academic records, created by schema migration v1: one set for every record kind, keyed by
// entity type and ID. Query rows keep the record as JSON plus its parent ID and creation time, so screens can list records
// without opening their documents.
export const recordDocumentTables = [
  `CREATE TABLE sync_record_documents (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, body TEXT NOT NULL,
    PRIMARY KEY(app_data_id, generation, entity_type, entity_id))`,
  `CREATE TABLE sync_record_views (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, parent_id TEXT,
    record_json TEXT NOT NULL, deleted INTEGER NOT NULL, conflicts_json TEXT NOT NULL, heads_json TEXT NOT NULL, created_at INTEGER NOT NULL,
    PRIMARY KEY(app_data_id, generation, entity_type, entity_id))`,
  'CREATE INDEX sync_record_views_parent ON sync_record_views (app_data_id, generation, entity_type, parent_id)',
  `CREATE TABLE sync_record_uploads (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
    body TEXT NOT NULL, token TEXT NOT NULL, PRIMARY KEY(app_data_id, generation, entity_type, entity_id))`,
  `CREATE TABLE sync_record_receipts (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, request_id TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
    intent TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(app_data_id, generation, request_id))`,
] as const;
