// Sync status indicator: a cloud icon for local mode, syncing, synced or not synced, announcing sync problems once; each
// view decides which page it opens.
import { useSyncExternalStore } from 'react';
import { Tooltip, TooltipTrigger } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import { syncStatus } from '../syncStatusStore';
import { syncPresentation, useSyncAnnouncement } from './syncStatusDisplay';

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
  const button = <Button variant={compact ? 'primary' : 'plain'} iconOnly={compact} iconSize={iconSize} aria-label={`Sync: ${label}`}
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
