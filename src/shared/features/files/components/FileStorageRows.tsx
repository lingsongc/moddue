// The Account page's Storage group: how much space files use on this device, with the part kept available offline, and
// Clear downloaded files, which removes the copies that are safe to clear and says how much it freed, or why nothing went.
import { useState } from 'react';
import { Broom, HardDrive } from '@keyline-icons/react';
import { ListGroup, ListRow } from '../../../components/ListRow/ListRow';
import { showToast } from '../../../components/Toast/toastQueue';
import { useLocalQuery } from '../../../data/localQueries';
import { contentCache } from '../data-access/attachmentStore';
import type { StorageUse } from '../transfers/contentCache';
import { formatFileSize } from '../fileListView';

export function FileStorageRows() {
  const { query } = useLocalQuery(['attachments', 'storage'], () => contentCache.usage());
  const [clearing, setClearing] = useState(false);
  const value = query.status !== 'loaded' ? undefined
    : query.value.offlineBytes > 0 ? `${formatFileSize(query.value.totalBytes)} · ${formatFileSize(query.value.offlineBytes)} available offline`
    : formatFileSize(query.value.totalBytes);
  const clear = async () => {
    setClearing(true);
    try {
      const freed = await contentCache.clear();
      showToast({ message: clearedMessage(freed, await contentCache.usage()) });
    } catch {
      showToast({ message: 'Couldn’t clear downloaded files. Try again.', tone: 'error' });
    } finally {
      setClearing(false);
    }
  };
  return <ListGroup title="Storage">
    <ListRow icon={<HardDrive size={20} />} label="Files on this device" value={value} />
    <ListRow icon={<Broom size={20} />} label="Clear downloaded files" isPending={clearing} onPress={() => { void clear(); }} />
  </ListGroup>;
}

/** What Clear downloaded files reports, given what it freed and the storage left afterwards. */
export function clearedMessage(freed: number, after: StorageUse): string {
  if (freed) return `Cleared ${formatFileSize(freed)}.`;
  return after.onlyHereBytes ? 'Nothing to clear. Files that aren’t in Google Drive yet stay on this device.' : 'Nothing to clear.';
}
