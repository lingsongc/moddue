// App sync status icon with an accessible label, and the app's one live region for sync problems.
import { useSyncExternalStore } from 'react';
import { syncStatus } from '../syncStatusStore';
import { syncPresentation, useSyncAnnouncement } from './syncStatusDisplay';

type SyncStatusIndicatorProps = {
  iconSize?: number;
  className?: string;
};

export function SyncStatusIndicator({ iconSize = 24, className }: SyncStatusIndicatorProps) {
  const status = useStatus();
  if (status.kind === 'loading') return null;
  const { icon: StatusIcon, label } = syncPresentation(status);
  return <span role="img" aria-label={`Sync: ${label}`} className={className}>
    <StatusIcon size={iconSize} aria-hidden="true" />
  </span>;
}

// Stays mounted across pages and layouts, so moving between them neither loses nor repeats an announcement.
export function SyncAnnouncements() {
  return useSyncAnnouncement(useStatus());
}

function useStatus() {
  return useSyncExternalStore(syncStatus.subscribe, syncStatus.getState, syncStatus.getState);
}
