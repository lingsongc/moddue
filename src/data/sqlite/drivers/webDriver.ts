import { BEGIN_TRANSACTION } from '../sqlWrapper';
import type { SqlDriver, SqlRow, SqlValue } from '../sqlTypes';

type WorkerMessage =
  | { type: 'ready' }
  | { type: 'fatal'; error: SerializedError }
  | { id: number; result?: unknown; error?: SerializedError };

interface SerializedError {
  name?: string;
  message?: string;
  code?: number;
}

interface PendingRequest {
  resolve(value: unknown): void;
  reject(reason: unknown): void;
  timeout: ReturnType<typeof setTimeout>;
}

const startupTimeoutMs = 15_000;
const requestTimeoutMs = 15_000;
const beginRetryDelaysMs = [40, 80, 160, 320];

export async function openWebDriver(name: string): Promise<SqlDriver> {
  const worker = new Worker(new URL('./webDriver.worker.ts', import.meta.url), {
    type: 'module',
    name,
  });
  const pending = new Map<number, PendingRequest>();
  let requestId = 0;
  let ready = false;
  let closed = false;
  let workerFailure: Error | undefined;
  let resolveReady!: () => void;
  let rejectReady!: (error: Error) => void;
  const readyPromise = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const startupTimeout = setTimeout(() => failWorker(new Error('SQLite worker startup timed out')), startupTimeoutMs);

  worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
    const message = event.data;
    if ('type' in message && message.type === 'ready') {
      ready = true;
      clearTimeout(startupTimeout);
      resolveReady();
      return;
    }
    if ('type' in message && message.type === 'fatal') {
      failWorker(toError(message.error, 'SQLite worker failed to initialize'));
      return;
    }
    if (!('id' in message)) return;
    const request = pending.get(message.id);
    if (!request) return;
    clearTimeout(request.timeout);
    pending.delete(message.id);
    if (message.error) request.reject(toError(message.error, 'SQLite request failed'));
    else request.resolve(message.result);
  };
  worker.onerror = (event) => {
    event.preventDefault();
    failWorker(new Error(event.message || 'SQLite worker crashed'));
  };
  worker.onmessageerror = () => failWorker(new Error('SQLite worker sent an unreadable message'));

  function failWorker(error: Error): void {
    if (workerFailure || closed) return;
    workerFailure = error;
    clearTimeout(startupTimeout);
    rejectReady(error);
    for (const request of pending.values()) {
      clearTimeout(request.timeout);
      request.reject(error);
    }
    pending.clear();
    worker.terminate();
  }

  async function request(type: 'execute' | 'query' | 'close', sql?: string, params: readonly SqlValue[] = []): Promise<unknown> {
    if (workerFailure) throw workerFailure;
    if (closed) throw new Error('SQLite worker is closed');
    await readyPromise;
    if (workerFailure) throw workerFailure;

    const id = ++requestId;
    return new Promise<unknown>((resolve, reject) => {
      const timeout = setTimeout(() => {
        const error = new Error(`SQLite ${type} request timed out`);
        const pendingRequest = pending.get(id);
        if (!pendingRequest) return;
        pending.delete(id);
        pendingRequest.reject(error);
        failWorker(error);
      }, requestTimeoutMs);
      pending.set(id, { resolve, reject, timeout });
      worker.postMessage({ id, type, ...(sql === undefined ? {} : { sql }), params });
    });
  }

  try {
    await readyPromise;
  } catch (error) {
    clearTimeout(startupTimeout);
    throw error;
  }

  return {
    async execute(sql, params = []): Promise<void> {
      if (sql === BEGIN_TRANSACTION) {
        await withBusyRetry(() => request('execute', sql, params));
        return;
      }
      await request('execute', sql, params);
    },
    async query(sql, params = []): Promise<readonly SqlRow[]> {
      const result = await request('query', sql, params);
      if (!Array.isArray(result)) throw new Error('SQLite worker returned an invalid query result');
      return result as SqlRow[];
    },
    // createDatabase already blocks SQL once close starts and merges overlapping close calls.
    async close(): Promise<void> {
      if (closed) return;
      try {
        // Ask the worker to release its OPFS handles before it is terminated.
        if (!workerFailure) await request('close');
      } finally {
        closed = true;
        worker.terminate();
      }
    },
  };

  async function withBusyRetry(operation: () => Promise<unknown>): Promise<void> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await operation();
        return;
      } catch (error) {
        const delay = beginRetryDelaysMs[attempt];
        if (delay === undefined || !isBusyError(error)) throw error;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
}

function isBusyError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = 'code' in error ? error.code : undefined;
  if (typeof code === 'number' && (code & 0xff) === 5) return true;
  return /SQLITE_BUSY|database is locked/i.test(error.message);
}

function toError(serialized: SerializedError, fallback: string): Error {
  const error = new Error(serialized.message || fallback);
  error.name = serialized.name || 'Error';
  if (typeof serialized.code === 'number') Object.assign(error, { code: serialized.code });
  return error;
}
