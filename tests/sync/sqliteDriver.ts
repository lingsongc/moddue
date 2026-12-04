import { DatabaseSync } from 'node:sqlite';
import type { Database, SqlDriver, SqlValue } from '../../src/data/sqlite/sqlTypes';
import { createDatabase } from '../../src/data/sqlite/sqlWrapper';

export function openTestDatabase(file: string, before?: (sql: string) => void): Database {
  const sqlite = new DatabaseSync(file);
  sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
  const driver: SqlDriver = {
    async execute(sql: string, values: readonly SqlValue[] = []) {
      before?.(sql);
      sqlite.prepare(sql).run(...values);
    },
    async query(sql: string, values: readonly SqlValue[] = []) {
      return sqlite.prepare(sql).all(...values).map(row => ({ ...row }));
    },
    async close() { sqlite.close(); },
  };
  return createDatabase(driver);
}
