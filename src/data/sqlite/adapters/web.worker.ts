import initSqlite from '@sqlite.org/sqlite-wasm';
import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm';
import wasmUrl from '@sqlite.org/sqlite-wasm/sqlite3.wasm?url';
import type { SqlValue } from '../types';

type WorkerRequest =
  | { id: number; type: 'execute'; sql: string; params: readonly SqlValue[] }
  | { id: number; type: 'query'; sql: string; params: readonly SqlValue[] }
  | { id: number; type: 'close' };

interface WorkerScope {
  name: string;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: unknown): void;
}

const scope = self as WorkerScope;
const busyTimeoutMs = 2_000;
type OpfsDatabase = InstanceType<Sqlite3Static['oo1']['OpfsDb']>;
let database: OpfsDatabase | undefined;

async function initialize(): Promise<void> {
  const initializeWithOptions = initSqlite as unknown as (options: { locateFile(path: string, prefix: string): string }) => Promise<Sqlite3Static>;
  const sqlite3 = await initializeWithOptions({
    locateFile: (path, prefix) => (path === 'sqlite3.wasm' ? wasmUrl : new URL(path, prefix || import.meta.url).href),
  });
  if (!sqlite3.oo1.OpfsDb) {
    throw new Error('SQLite OPFS is unavailable in this browser context');
  }

  database = new sqlite3.oo1.OpfsDb(databaseFilename(), 'c');
  database.exec(`PRAGMA busy_timeout = ${busyTimeoutMs}`);
  database.exec('PRAGMA foreign_keys = ON');
}

const initialized = initialize();
void initialized.then(
  () => scope.postMessage({ type: 'ready' }),
  (error: unknown) => scope.postMessage({ type: 'fatal', error: serializeError(error) }),
);

scope.onmessage = (event): void => {
  const request = event.data;
  void initialized.then(() => handleRequest(request)).catch((error: unknown) => {
    scope.postMessage({ id: request.id, error: serializeError(error) });
  });
};

function handleRequest(request: WorkerRequest): void {
  if (request.type === 'close') {
    database?.close();
    database = undefined;
    scope.postMessage({ id: request.id, result: null });
    return;
  }

  if (!database) throw new Error('SQLite worker is closed');

  if (request.type === 'execute') {
    database.exec({ sql: request.sql, bind: [...request.params], returnValue: 'this' });
    scope.postMessage({ id: request.id, result: null });
    return;
  }

  const rows = database.exec({ sql: request.sql, bind: [...request.params], rowMode: 'object', returnValue: 'resultRows' });
  scope.postMessage({ id: request.id, result: rows.map(normalizeRow) });
}

function normalizeRow(row: Record<string, unknown>): Record<string, string | number | null> {
  const normalized: Record<string, string | number | null> = {};
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === 'string' || value === null) {
      normalized[key] = value;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      normalized[key] = value;
    } else if (typeof value === 'bigint' && value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) {
      normalized[key] = Number(value);
    } else {
      throw new Error(`SQLite returned an unsupported value for column ${key}`);
    }
  }
  return normalized;
}

function databaseFilename(): string {
  const name = scope.name;
  if (!name || !/^[A-Za-z0-9._-]+$/.test(name)) throw new Error('Invalid SQLite database name');
  return `/${name}.sqlite3`;
}

function serializeError(error: unknown): { name: string; message: string; code?: number } {
  if (error instanceof Error) {
    const code = 'resultCode' in error && typeof error.resultCode === 'number' ? error.resultCode : undefined;
    return { name: error.name, message: error.message, ...(code === undefined ? {} : { code }) };
  }
  return { name: 'Error', message: String(error) };
}
