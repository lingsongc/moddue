// The page's one sync status, wired to the account connection, Sync now and the app database's pending uploads and change notifications, those of note text and annotations included.
import { appDatabase, appDatabaseName } from '../../data/appDatabase';
import { subscribeToChanges } from '../../data/changeNotifications';
import { countPendingUploads } from '../../sync/localRecords';
import { onNoteTextChange } from '../notes/data-access/noteStore';
import { onAnnotationChange } from '../pdf/data-access/annotationStore';
import { accountConnection } from './accountConnectionStore';
import { createSyncStatus } from './syncStatus';
import { syncNow } from './syncNowStore';

export const syncStatus = createSyncStatus({
  account: accountConnection,
  sync: syncNow,
  pendingUploads: () => appDatabase.run(countPendingUploads),
  subscribeChanges: listener => {
    const unsubscribeRecords = subscribeToChanges(appDatabaseName, listener);
    const unsubscribeText = onNoteTextChange(listener);
    const unsubscribeAnnotations = onAnnotationChange(listener);
    return () => { unsubscribeRecords(); unsubscribeText(); unsubscribeAnnotations(); };
  },
});
