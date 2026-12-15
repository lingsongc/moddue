// Drive transport tables, created by schema migration v1: the account binding with its discovery progress, and the files
// set aside for review (they stay on Drive).
export const driveTransportTables = [
  `CREATE TABLE drive_bindings (
    app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, account_sub TEXT NOT NULL, session_id TEXT, progress_json TEXT,
    PRIMARY KEY(app_data_id, generation))`,
  `CREATE TABLE drive_skipped (
    account_sub TEXT NOT NULL, app_data_id TEXT NOT NULL, generation INTEGER NOT NULL, file_id TEXT NOT NULL,
    reason TEXT NOT NULL, PRIMARY KEY(account_sub, app_data_id, generation, file_id))`,
] as const;
