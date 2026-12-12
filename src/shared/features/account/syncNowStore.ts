// The page's one Sync now runner, wired to the account connection, the app database, the task and Handbook counts and change notifications.
import { appDatabase, appDatabaseName } from '../../data/appDatabase';
import { notifyChange } from '../../data/changeNotifications';
import { createSyncNow } from '../../sync/drive/syncNow';
import { academicRepository } from '../academic/data-access/academicStore';
import { taskRepository } from '../tasks/data-access/taskStore';
import { accountConnection } from './accountConnectionStore';

export const syncNow = createSyncNow({
  account: accountConnection,
  managedDatabase: appDatabase,
  countRecords: async () => ({ tasks: await taskRepository.count(), handbooks: await academicRepository.countHandbooks() }),
  onRemoteCommit: () => notifyChange(appDatabaseName, 'sync'),
});
