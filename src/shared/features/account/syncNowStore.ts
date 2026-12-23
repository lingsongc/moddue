// The page's one Sync now runner, wired to the account connection, the app database, the task, event and Handbook counts,
// file content uploads and available-offline downloads under the File transfers setting, and change notifications.
import { appDatabase, appDatabaseName } from '../../data/appDatabase';
import { notifyChange } from '../../data/changeNotifications';
import { createSyncNow } from '../../sync/drive/syncNow';
import { transferPreference } from '../../shell/devicePreferences';
import { academicRepository } from '../academic/data-access/academicStore';
import { attachmentContents, contentCache, transferProgress } from '../files/data-access/attachmentStore';
import { connectionType, transferAllowed } from '../files/transfers/connection';
import { createOfflineDownloader } from '../files/transfers/contentDownloads';
import { createContentUploader } from '../files/transfers/contentUploads';
import { eventRepository } from '../events/data-access/eventStore';
import { announceNoteText } from '../notes/data-access/noteStore';
import { taskRepository } from '../tasks/data-access/taskStore';
import { accountConnection } from './accountConnectionStore';

export const syncNow = createSyncNow({
  account: accountConnection,
  managedDatabase: appDatabase,
  countRecords: async () => ({ tasks: await taskRepository.count(), events: await eventRepository.count(),
    handbooks: await academicRepository.countHandbooks() }),
  onRemoteCommit: () => notifyChange(appDatabaseName, 'sync'),
  onNoteText: announceNoteText,
  // Uploads go first; available-offline downloads take the run's next budget only once uploads have nothing more to send.
  async uploadFiles({ database, transport, scope, guard }) {
    const shared = {
      database, transport, scope, guard, contents: attachmentContents, progress: transferProgress,
      allowed: async () => transferAllowed(transferPreference(), await connectionType()),
      onChange: () => notifyChange(appDatabaseName, 'attachments'),
    };
    const uploads = await createContentUploader(shared).run();
    if (uploads.more) return uploads;
    const downloads = await createOfflineDownloader(shared).run();
    if (downloads.downloaded) void contentCache.trim().catch(() => {});
    return { more: downloads.more };
  },
});
