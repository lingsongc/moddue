// Worker that owns the browser OPFS SQLite database and runs requests from webDriver.ts.
import initSqlite from '@sqlite.org/sqlite-wasm';
import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm';
import wasmUrl from '@sqlite.org/sqlite-wasm/sqlite3.wasm?url';
import { normalizeRow } from './normalizeRow';
import type { SqlValue } from '../sqlTypes';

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
type OpfsConnection = InstanceType<Sqlite3Static['oo1']['OpfsDb']>;
let connection: OpfsConnection | undefined;

async function initialize(): Promise<void> {
  // The package types omit initializer options. locateFile points SQLite at Vite's bundled WASM file.
  const initializeWithOptions = initSqlite as unknown as (options: { locateFile(path: string, prefix: string): string }) => Promise<Sqlite3Static>;
  const sqlite3 = await initializeWithOptions({
    locateFile: (path, prefix) => (path === 'sqlite3.wasm' ? wasmUrl : new URL(path, prefix || import.meta.url).href),
  });
  if (!sqlite3.oo1.OpfsDb) {
    throw new Error('SQLite OPFS is unavailable in this browser context');
  }

  connection = new sqlite3.oo1.OpfsDb(databaseFilename(), 'c');
  connection.exec(`PRAGMA busy_timeout = ${busyTimeoutMs}`);
  connection.exec('PRAGMA foreign_keys = ON');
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
    connection?.close();
    connection = undefined;
    scope.postMessage({ id: request.id, result: null });
    return;
  }

  if (!connection) throw new Error('SQLite worker is closed');

  if (request.type === 'execute') {
    connection.exec({ sql: request.sql, bind: [...request.params], returnValue: 'this' });
    scope.postMessage({ id: request.id, result: null });
    return;
  }

  const rows = connection.exec({ sql: request.sql, bind: [...request.params], rowMode: 'object', returnValue: 'resultRows' });
  scope.postMessage({ id: request.id, result: rows.map(normalizeRow) });
}

// openDatabase has already checked the name that webDriver.ts passes as the worker name.
function databaseFilename(): string {
  return `/${scope.name}.sqlite3`;
}

function serializeError(error: unknown): { name: string; message: string; code?: number } {
  if (error instanceof Error) {
    const code = 'resultCode' in error && typeof error.resultCode === 'number' ? error.resultCode : undefined;
    return { name: error.name, message: error.message, ...(code === undefined ? {} : { code }) };
  }
  return { name: 'Error', message: String(error) };
}
