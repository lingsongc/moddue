// Recognises SQLite's "database or disk is full" error from the web worker, native plugin and Node drivers, including
// when it arrives inside a failed transaction's AggregateError.
export function isStorageFullError(error: unknown): boolean {
  if (error instanceof AggregateError) return error.errors.some(isStorageFullError);
  if (!(error instanceof Error)) return false;
  const { code, errcode } = error as { code?: unknown; errcode?: unknown };
  const result = typeof code === 'number' ? code : errcode;
  if (typeof result === 'number' && (result & 0xff) === 13) return true;
  return /SQLITE_FULL|database or disk is full/i.test(error.message);
}
