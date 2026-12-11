// How sync status is shown, shared by the sync status indicator and the web sidebar's account button: a cloud icon and
// label for each status, and a live region that announces sync problems.
import { useEffect, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { CloudAlert, CloudCheck, CloudOff, CloudSync } from '@keyline-icons/react';
import { syncAnnouncement, type AnnouncedSyncProblem, type SyncStatus } from '../syncStatus';

// Announces a sync problem once, and again only after a sync succeeds or the account disconnects.
export function useSyncAnnouncement(status: SyncStatus) {
  const announced = useRef<AnnouncedSyncProblem>('opening');
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const next = syncAnnouncement(announced.current, status);
    announced.current = next.announced;
    if (next.message) setAnnouncement(next.message);
    else if (next.announced === null) setAnnouncement('');
  }, [status]);

  return <VisuallyHidden elementType="span" role="status">{announcement}</VisuallyHidden>;
}

export function syncPresentation(status: Exclude<SyncStatus, { kind: 'loading' }>) {
  switch (status.kind) {
    case 'local': return { icon: CloudOff, label: 'Local only' };
    case 'syncing': return { icon: CloudSync, label: 'Syncing…' };
    case 'synced': return { icon: CloudCheck, label: 'Synced' };
    case 'unsynced': return {
      icon: CloudAlert,
      label: status.reason === 'reconnect' ? 'Reconnect to sync' : status.reason === 'failed' ? 'Sync didn’t finish' : 'Not synced yet',
    };
  }
}
