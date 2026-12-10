// Web sidebar account button: the account picture, the email or "Not connected", and the sync status, opening the Account
// page. Compressed, it shows the picture alone, marked when sync needs attention, with the details in a tooltip.
import { useSyncExternalStore } from 'react';
import { Button, Tooltip, TooltipTrigger } from 'react-aria-components';
import { User } from '@keyline-icons/react';
import { syncPresentation, useSyncAnnouncement } from '../../../shared/features/account/components/SyncStatusIndicator';
import { syncStatus } from '../../../shared/features/account/syncStatusStore';
import { useAccountConnection } from '../../../shared/features/account/useAccountConnection';
import styles from './SidebarAccountButton.module.css';

type SidebarAccountButtonProps = { compressed: boolean; current: boolean; tooltipClassName: string; onPress: () => void };

export function SidebarAccountButton({ compressed, current, tooltipClassName, onPress }: SidebarAccountButtonProps) {
  const { state } = useAccountConnection();
  const status = useSyncExternalStore(syncStatus.subscribe, syncStatus.getState);
  const liveRegion = useSyncAnnouncement(status);
  const email = state.status === 'connected' || state.status === 'reconnect' ? state.account.email : null;
  const name = email ?? (state.status === 'loading' ? 'Account' : 'Not connected');
  const presentation = status.kind === 'loading' ? null : syncPresentation(status);
  const StatusIcon = presentation?.icon;
  const attention = status.kind === 'unsynced';
  const label = presentation ? `Account: ${name}. Sync: ${presentation.label}` : `Account: ${name}`;

  return <>
    <TooltipTrigger delay={350} isDisabled={!compressed}>
      <Button className={styles.account} data-compressed={compressed} aria-label={label} aria-current={current ? 'page' : undefined} onPress={onPress}>
        <span className={styles.avatar} aria-hidden="true">
          {email ? email.charAt(0).toUpperCase() : <User size={20} />}
          {compressed && attention && <span className={styles.mark} />}
        </span>
        {!compressed && <span className={styles.text} aria-hidden="true">
          <span className={styles.name}>{name}</span>
          {presentation && StatusIcon && <span className={styles.status}><StatusIcon size={16} />{presentation.label}</span>}
        </span>}
      </Button>
      <Tooltip placement="right" offset={12} className={tooltipClassName}>{presentation ? `${name} · ${presentation.label}` : name}</Tooltip>
    </TooltipTrigger>
    {liveRegion}
  </>;
}
