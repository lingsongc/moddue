// App sync status icon with an accessible label and one-time announcements for sync problems.
import { useSyncExternalStore } from 'react';
import { syncStatus } from '../syncStatusStore';
import { syncPresentation, useSyncAnnouncement } from './syncStatusDisplay';

type SyncStatusIndicatorProps = {
  iconSize?: number;
  className?: string;
};

export function SyncStatusIndicator({ iconSize = 24, className }: SyncStatusIndicatorProps) {
  const status = useSyncExternalStore(syncStatus.subscribe, syncStatus.getState);
  const liveRegion = useSyncAnnouncement(status);
  if (status.kind === 'loading') return liveRegion;
  const { icon: StatusIcon, label } = syncPresentation(status);
  return <>
    <span role="img" aria-label={`Sync: ${label}`} className={className}>
      <StatusIcon size={iconSize} aria-hidden="true" />
    </span>
    {liveRegion}
  </>;
}
