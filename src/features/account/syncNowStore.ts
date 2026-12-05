// The page's one Sync now runner, wired to the account connection, the app database and task change notifications.
import { appDatabase, appDatabaseName } from '../../data/appDatabase';
import { notifyChange } from '../../data/changeNotifications';
import { createSyncNow } from '../../sync/drive/syncNow';
import { taskRepository } from '../tasks/data-access/taskStore';
import { accountConnection } from './accountConnectionStore';

export const syncNow = createSyncNow({
  account: accountConnection,
  connection: appDatabase,
  countTasks: () => taskRepository.count(),
  onRemoteCommit: () => notifyChange(appDatabaseName, 'tasks'),
});
