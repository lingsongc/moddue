import { DatabaseSync } from 'node:sqlite';
import type { SqlDriver, SqlValue, SqlRow } from '../../src/data/sqlite/sqlTypes';

export function createTestDriver(): SqlDriver {
  const database = new DatabaseSync(':memory:');

  return {
    async execute(sql: string, params: readonly SqlValue[] = []): Promise<void> {
      database.prepare(sql).run(...params);
    },
    async query(sql: string, params: readonly SqlValue[] = []): Promise<readonly SqlRow[]> {
      return database.prepare(sql).all(...params).map((row) => ({ ...row })) as SqlRow[];
    },
    async close(): Promise<void> {
      database.close();
    },
  };
}
