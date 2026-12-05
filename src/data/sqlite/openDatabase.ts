// Opens the SQLite database for the current platform and applies migrations.
import { Capacitor } from '@capacitor/core';
import { createDatabase } from './sqlWrapper';
import { openNativeDriver } from './drivers/nativeDriver';
import { openWebDriver } from './drivers/webDriver';
import { migrateDatabase } from './migrations';
import type { Database } from './sqlTypes';

export async function openDatabase(name: string): Promise<Database> {
  // The name becomes a plugin connection name or an OPFS file name, so it is checked once here.
  if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new Error('Invalid SQLite database name');
  const driver = Capacitor.isNativePlatform() ? await openNativeDriver(name) : await openWebDriver(name);
  const database = createDatabase(driver);
  try {
    await migrateDatabase(database);
    return database;
  } catch (error) {
    try {
      await database.close();
    } catch (closeError) {
      throw new AggregateError([error, closeError], 'SQLite startup failed and the connection could not be closed');
    }
    throw error;
  }
}
