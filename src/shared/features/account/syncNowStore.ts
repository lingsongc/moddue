// The page's one Sync now runner, wired to the account connection, the app database, the task, event and Handbook counts,
// file content uploads under the File transfers setting, and change notifications.
import { appDatabase, appDatabaseName } from '../../data/appDatabase';
import { notifyChange } from '../../data/changeNotifications';
import { createSyncNow } from '../../sync/drive/syncNow';
import { transferPreference } from '../../shell/devicePreferences';
import { academicRepository } from '../academic/data-access/academicStore';
import { attachmentContents, transferProgress } from '../files/data-access/attachmentStore';
import { connectionType, transferAllowed } from '../files/transfers/connection';
import { createContentUploader } from '../files/transfers/contentUploads';
import { eventRepository } from '../events/data-access/eventStore';
import { taskRepository } from '../tasks/data-access/taskStore';
import { accountConnection } from './accountConnectionStore';

export const syncNow = createSyncNow({
  account: accountConnection,
  managedDatabase: appDatabase,
  countRecords: async () => ({ tasks: await taskRepository.count(), events: await eventRepository.count(),
    handbooks: await academicRepository.countHandbooks() }),
  onRemoteCommit: () => notifyChange(appDatabaseName, 'sync'),
  uploadFiles: ({ database, transport, scope, guard }) => createContentUploader({
    database, transport, scope, guard, contents: attachmentContents, progress: transferProgress,
    allowed: async () => transferAllowed(transferPreference(), await connectionType()),
    onChange: () => notifyChange(appDatabaseName, 'attachments'),
  }).run(),
});
