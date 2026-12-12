// Remembers the one connected Google account (sub and email) on this device; access tokens are never stored.
import * as v from 'valibot';
import { appDatabase } from '../../data/appDatabase';
import type { ManagedDatabase } from '../../data/sqlite/managedDatabase';
import type { GoogleAccount } from './credentials';

export interface ConnectedAccountStore {
  read(): Promise<GoogleAccount | null>;
  // False when a different account is already stored; it is never replaced.
  save(account: GoogleAccount): Promise<boolean>;
  clear(): Promise<void>;
}

const rowSchema = v.object({ account_sub: v.pipe(v.string(), v.nonEmpty()), email: v.string() });

export function createConnectedAccountStore(managedDatabase: ManagedDatabase): ConnectedAccountStore {
  return {
    read: () => managedDatabase.run(async database => {
      const [row] = await database.query('SELECT account_sub, email FROM connected_google_account WHERE id = 1');
      if (!row) return null;
      const { account_sub, email } = v.parse(rowSchema, row);
      return { sub: account_sub, email };
    }),
    save: account => managedDatabase.run(database => database.transaction(async tx => {
      await tx.execute(
        `INSERT INTO connected_google_account (id, account_sub, email) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET email = excluded.email WHERE account_sub = excluded.account_sub`,
        [account.sub, account.email],
      );
      const [row] = await tx.query('SELECT account_sub FROM connected_google_account WHERE id = 1');
      return row?.account_sub === account.sub;
    })),
    clear: () => managedDatabase.run(database => database.execute('DELETE FROM connected_google_account')),
  };
}

export const connectedAccountStore = createConnectedAccountStore(appDatabase);
