// The app-wide file repository, sharing the page's database, with contents in OPFS on the web and the app's private
// folder on Android. Leftover contents from an interrupted add are cleared the first time files are listed.
import { Capacitor } from '@capacitor/core';
import { appDatabase, appDatabaseName } from '../../../data/appDatabase';
import { createAttachmentRepository, type AttachmentRepository } from './attachmentRepository';
import { createNativeContentStore } from './nativeContentStore';
import { createOpfsContentStore } from './opfsContentStore';

const repository = createAttachmentRepository(Capacitor.isNativePlatform() ? createNativeContentStore() : createOpfsContentStore(),
  appDatabaseName, { managedDatabase: appDatabase });
let swept = false;

export const attachmentRepository: AttachmentRepository = {
  ...repository,
  list() {
    if (!swept) {
      swept = true;
      void repository.sweep().catch(() => { swept = false; });
    }
    return repository.list();
  },
};
