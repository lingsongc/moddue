// The signed-in Drive with this device's dataset in it, for work outside a sync run, and the app-wide file downloader that
// uses it; the download cache is trimmed after each download.
import { appDatabase, appDatabaseName } from '../../../data/appDatabase';
import { notifyChange } from '../../../data/changeNotifications';
import { databaseThrough } from '../../../data/sqlite/managedDatabase';
import { createDriveTransport } from '../../../sync/drive/driveTransport';
import { readLocalScope } from '../../../sync/localRecords';
import { accountConnection } from '../../account/accountConnectionStore';
import { attachmentContents, contentCache, transferProgress } from '../data-access/attachmentStore';
import { createContentDownloader } from './contentDownloads';

const database = databaseThrough(appDatabase);

/** Null without a usable Google connection, or while this device's dataset isn't linked to the account. */
export async function connectedDrive() {
  const grant = accountConnection.grant();
  if (!grant) return null;
  const local = await readLocalScope(database);
  const [bound] = await database.query("SELECT 1 FROM cloud_datasets WHERE account_sub = ? AND app_data_id = ? AND generation = ? AND status = 'bound'",
    [grant.account.sub, local.appDataId, local.generation]);
  if (!bound) return null;
  return { transport: await createDriveTransport(grant, grant.account.sub), scope: { accountSub: grant.account.sub, ...local } };
}

export const fileDownloads = createContentDownloader({
  database, contents: attachmentContents, progress: transferProgress,
  onChange: () => {
    notifyChange(appDatabaseName, 'attachments');
    void contentCache.trim().catch(() => {});
  },
  transport: connectedDrive,
});
