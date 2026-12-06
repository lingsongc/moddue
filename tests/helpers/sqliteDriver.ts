import { DatabaseSync } from 'node:sqlite';
import type { Database, SqlDriver, SqlRow, SqlValue } from '../../src/shared/data/sqlite/sqlTypes';
import { createDatabase } from '../../src/shared/data/sqlite/sqlWrapper';

export function createTestDriver(file = ':memory:', before?: (sql: string) => void): SqlDriver {
  const sqlite = new DatabaseSync(file);
  if (file !== ':memory:') sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
  return {
    async execute(sql: string, values: readonly SqlValue[] = []) {
      before?.(sql);
      sqlite.prepare(sql).run(...values);
    },
    async query(sql: string, values: readonly SqlValue[] = []) {
      return sqlite.prepare(sql).all(...values).map(row => ({ ...row })) as SqlRow[];
    },
    async close() { sqlite.close(); },
  };
}

export function openTestDatabase(file: string, before?: (sql: string) => void): Database {
  return createDatabase(createTestDriver(file, before));
}
