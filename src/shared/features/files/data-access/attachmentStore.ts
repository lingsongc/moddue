// The app-wide file and link repositories, sharing the page's database, with contents in OPFS on the web and the app's private
// folder on Android, the download cache and the live progress of file transfers. Leftover contents from an interrupted add
// are cleared, and the cache trimmed, the first time files are listed; turning Available offline off trims it too.
import { Capacitor } from '@capacitor/core';
import { appDatabase, appDatabaseName } from '../../../data/appDatabase';
import { notifyChange } from '../../../data/changeNotifications';
import { databaseThrough } from '../../../data/sqlite/managedDatabase';
import { createContentCache } from '../transfers/contentCache';
import { createTransferProgress } from '../transfers/transferProgress';
import { createAttachmentRepository, type AttachmentRepository } from './attachmentRepository';
import { createLinkRepository } from './linkRepository';
import { createNativeContentStore } from './nativeContentStore';
import { createOpfsContentStore } from './opfsContentStore';

export const attachmentContents = Capacitor.isNativePlatform() ? createNativeContentStore() : createOpfsContentStore();
export const transferProgress = createTransferProgress();
export const contentCache = createContentCache({ database: databaseThrough(appDatabase), contents: attachmentContents,
  onChange: () => notifyChange(appDatabaseName, 'attachments') });
export const linkRepository = createLinkRepository(appDatabaseName, { managedDatabase: appDatabase });
const repository = createAttachmentRepository(attachmentContents, appDatabaseName, { managedDatabase: appDatabase });
let swept = false;

export const attachmentRepository: AttachmentRepository = {
  ...repository,
  list() {
    if (!swept) {
      swept = true;
      void repository.sweep().then(() => contentCache.trim()).catch(() => { swept = false; });
    }
    return repository.list();
  },
  async setAvailableOffline(target, on) {
    await repository.setAvailableOffline(target, on);
    if (!on) void contentCache.trim().catch(() => {});
  },
};
