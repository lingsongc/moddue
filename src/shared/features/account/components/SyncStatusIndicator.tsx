// Sync status indicator: a cloud icon for local mode, syncing, synced or not synced; each view decides which page it opens.
import { useSyncExternalStore } from 'react';
import { Tooltip, TooltipTrigger } from 'react-aria-components';
import { CloudAlert, CloudCheck, CloudOff, CloudSync } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { Icon } from '../../../components/Icon';
import type { SyncStatus } from '../syncStatus';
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
  if (status.kind === 'loading') return null;
  const { icon, label } = presentation(status);
  const button = <Button variant={compact ? 'icon' : 'text'} iconSize={iconSize} aria-label={`Sync: ${label}`}
    icon={<Icon icon={icon} size={iconSize} />} expandTouchTarget className={className} onPress={onPress}>
    {!compact && label}
  </Button>;
  if (!tooltipClassName) return button;
  return <TooltipTrigger delay={350} isDisabled={!compact}>
    {button}
    <Tooltip placement="right" offset={12} className={tooltipClassName}>{label}</Tooltip>
  </TooltipTrigger>;
}

function presentation(status: Exclude<SyncStatus, { kind: 'loading' }>) {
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
