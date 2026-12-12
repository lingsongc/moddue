// The page's one managed app database, shared by every repository so native SQLite never sees two users of one connection.
import { createManagedDatabase } from './sqlite/managedDatabase';

export const appDatabaseName = 'moddue';

export const appDatabase = createManagedDatabase(async () => {
  const { openDatabase } = await import('./sqlite/openDatabase');
  return openDatabase(appDatabaseName);
});
