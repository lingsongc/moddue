// Contracts for SQL drivers, executors and databases.
export type SqlValue = string | number | null;

export type SqlRow = Record<string, unknown>;

export interface SqlExecutor {
  execute(sql: string, params?: readonly SqlValue[]): Promise<void>;
  query(sql: string, params?: readonly SqlValue[]): Promise<readonly SqlRow[]>;
}

export interface Database extends SqlExecutor {
  transaction<T>(operation: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export interface SqlDriver extends SqlExecutor {
  close(): Promise<void>;
}
