// The page's single connection to the app database, shared by every repository so native SQLite never sees two users of one connection.
import { createDatabaseConnection } from './sqlite/databaseConnection';

export const appDatabaseName = 'moddue';

export const appDatabase = createDatabaseConnection(async () => {
  const { openDatabase } = await import('./sqlite/openDatabase');
  return openDatabase(appDatabaseName);
});
