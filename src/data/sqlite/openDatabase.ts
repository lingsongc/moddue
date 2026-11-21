import { Capacitor } from '@capacitor/core';
import { createDatabase } from './database';
import { openNativeDriver } from './adapters/native';
import { openWebDriver } from './adapters/web';
import { migrateDatabase } from './migrations';
import type { Database } from './types';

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
