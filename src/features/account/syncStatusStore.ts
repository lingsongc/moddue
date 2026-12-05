// The page's one sync status, wired to the account connection, Sync now and the task repository.
import { taskRepository } from '../tasks/data-access/taskStore';
import { accountConnection } from './accountConnectionStore';
import { createSyncStatus } from './syncStatus';
import { syncNow } from './syncNowStore';

export const syncStatus = createSyncStatus({
  account: accountConnection,
  sync: syncNow,
  pendingUploads: () => taskRepository.pendingUploads(),
  subscribeTasks: listener => taskRepository.subscribe(listener),
});
