// The page's one sync status, wired to the account connection, Sync now and the app database's pending uploads and change notifications.
import { appDatabase, appDatabaseName } from '../../data/appDatabase';
import { subscribeToChanges } from '../../data/changeNotifications';
import { countPendingUploads } from '../../sync/localRecords';
import { accountConnection } from './accountConnectionStore';
import { createSyncStatus } from './syncStatus';
import { syncNow } from './syncNowStore';

export const syncStatus = createSyncStatus({
  account: accountConnection,
  sync: syncNow,
  pendingUploads: () => appDatabase.run(countPendingUploads),
  subscribeChanges: listener => subscribeToChanges(appDatabaseName, listener),
});
