// Task sync tables, created by schema migration v1: native documents, query rows, pending uploads,
// save receipts, and the Drive transport's binding, publication and inbox state.
export const taskDocumentTables = [
  `CREATE TABLE sync_task_documents (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, task_id TEXT NOT NULL, body TEXT NOT NULL,
    PRIMARY KEY(app_data_id, generation, task_id))`,
  `CREATE TABLE sync_task_views (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, task_id TEXT NOT NULL,
    title TEXT NOT NULL, module_id TEXT, category TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('pending', 'ongoing', 'done')),
    deadline_json TEXT, deleted INTEGER NOT NULL, conflicts_json TEXT NOT NULL, heads_json TEXT NOT NULL,
    PRIMARY KEY(app_data_id, generation, task_id))`,
  `CREATE TABLE sync_task_uploads (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, task_id TEXT NOT NULL, body TEXT NOT NULL, token TEXT NOT NULL,
    PRIMARY KEY(app_data_id, generation, task_id))`,
  `CREATE TABLE sync_task_receipts (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, request_id TEXT NOT NULL, task_id TEXT NOT NULL,
    intent TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(app_data_id, generation, request_id))`,
] as const;

export const driveTaskTables = [
  `CREATE TABLE drive_task_bindings (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, account_sub TEXT NOT NULL, session_id TEXT, progress_json TEXT,
    PRIMARY KEY(app_data_id, generation))`,
  `CREATE TABLE drive_task_publications (
    account_sub TEXT NOT NULL, app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, file_id TEXT NOT NULL,
    task_id TEXT NOT NULL, token TEXT NOT NULL, body TEXT NOT NULL, published INTEGER NOT NULL,
    PRIMARY KEY(account_sub, app_data_id, generation, file_id), UNIQUE(account_sub, app_data_id, generation, task_id, token))`,
  `CREATE TABLE drive_task_inbox (
    account_sub TEXT NOT NULL, app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, file_id TEXT NOT NULL,
    body TEXT, classification TEXT NOT NULL, PRIMARY KEY(account_sub, app_data_id, generation, file_id))`,
] as const;
