// Converts a driver row into plain SQL values.
import type { SqlRow } from '../sqlTypes';

export function normalizeRow(row: unknown): SqlRow {
  if (row === null || typeof row !== 'object' || Array.isArray(row)) throw new Error('SQLite returned an invalid row');
  const normalized: SqlRow = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === null || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) {
      normalized[key] = value;
    } else if (typeof value === 'bigint' && Number.isSafeInteger(Number(value))) {
      // SQLite's WASM build can return integers as bigint.
      normalized[key] = Number(value);
    } else {
      throw new Error(`SQLite returned an unsupported value for column ${key}`);
    }
  }
  return normalized;
}
