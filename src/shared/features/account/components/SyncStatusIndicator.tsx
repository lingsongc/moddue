// Sync status indicator: a cloud icon for local mode, syncing, synced or not synced, announcing sync problems once; each
// view decides which page it opens. Its icon and label, and the announcement, are shared with the web sidebar's account button.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Tooltip, TooltipTrigger, VisuallyHidden } from 'react-aria-components';
import { CloudAlert, CloudCheck, CloudOff, CloudSync } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { syncAnnouncement, type AnnouncedSyncProblem, type SyncStatus } from '../syncStatus';
import { syncStatus } from '../syncStatusStore';

type SyncStatusIndicatorProps = {
  compact: boolean;
  onPress(): void;
  iconSize?: number;
  className?: string;
  tooltipClassName?: string;
};

export function SyncStatusIndicator({ compact, onPress, iconSize = 20, className, tooltipClassName }: SyncStatusIndicatorProps) {
  const status = useSyncExternalStore(syncStatus.subscribe, syncStatus.getState);
  const liveRegion = useSyncAnnouncement(status);
  if (status.kind === 'loading') return liveRegion;
  const { icon: StatusIcon, label } = syncPresentation(status);
  const button = <Button variant={compact ? 'icon' : 'text'} iconSize={iconSize} aria-label={`Sync: ${label}`}
    icon={<StatusIcon size={iconSize} />} expandTouchTarget className={className} onPress={onPress}>
    {!compact && label}
  </Button>;
  if (!tooltipClassName) return <>{button}{liveRegion}</>;
  return <>
    <TooltipTrigger delay={350} isDisabled={!compact}>
      {button}
      <Tooltip placement="right" offset={12} className={tooltipClassName}>{label}</Tooltip>
    </TooltipTrigger>
    {liveRegion}
  </>;
}

// A live region that announces a sync problem once, and again only after a sync succeeds or the account disconnects.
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
