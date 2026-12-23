// Note text tables, all scoped to a dataset. Each saved edit is its own row, so tabs never overwrite each other. note_bodies
// tracks what still waits to upload with counters, because deleting text doesn't change a Yjs state vector, and keeps
// what search and image handling read from the text. note_versions holds the full copies shown as version history and uploaded.
export const noteTables: readonly string[] = [
  `CREATE TABLE note_updates (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, note_id TEXT NOT NULL, body TEXT NOT NULL
  )`,
  'CREATE INDEX note_updates_by_note ON note_updates (app_data_id, generation, note_id, seq)',
  `CREATE TABLE note_bodies (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, note_id TEXT NOT NULL,
    content_version INTEGER NOT NULL, edited_at INTEGER NOT NULL,
    local_edits INTEGER NOT NULL DEFAULT 0, uploaded_edits INTEGER NOT NULL DEFAULT 0, pending_since INTEGER,
    upload_now INTEGER NOT NULL DEFAULT 0 CHECK (upload_now IN (0, 1)),
    derived_seq INTEGER, search_text TEXT, image_ids_json TEXT,
    PRIMARY KEY (app_data_id, generation, note_id)
  )`,
  `CREATE TABLE note_versions (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, id TEXT NOT NULL, note_id TEXT NOT NULL,
    saved_at INTEGER NOT NULL, reason TEXT NOT NULL, content_version INTEGER NOT NULL, state TEXT NOT NULL,
    edits INTEGER, uploaded INTEGER NOT NULL DEFAULT 0 CHECK (uploaded IN (0, 1)),
    PRIMARY KEY (app_data_id, generation, id)
  )`,
];
