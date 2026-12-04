export const taskDocumentTables = [
  `CREATE TABLE IF NOT EXISTS sync_task_documents (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, task_id TEXT NOT NULL, body TEXT NOT NULL,
    PRIMARY KEY(app_data_id, generation, task_id))`,
  `CREATE TABLE IF NOT EXISTS sync_task_views (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, task_id TEXT NOT NULL,
    title TEXT NOT NULL, module_id TEXT, category TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('pending', 'ongoing', 'done')),
    deadline_json TEXT, deleted INTEGER NOT NULL, conflicts_json TEXT NOT NULL, heads_json TEXT NOT NULL,
    PRIMARY KEY(app_data_id, generation, task_id))`,
  `CREATE TABLE IF NOT EXISTS sync_task_uploads (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, task_id TEXT NOT NULL, body TEXT NOT NULL, token TEXT NOT NULL,
    PRIMARY KEY(app_data_id, generation, task_id))`,
  `CREATE TABLE IF NOT EXISTS sync_task_receipts (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, request_id TEXT NOT NULL, task_id TEXT NOT NULL,
    intent TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(app_data_id, generation, request_id))`,
] as const;
