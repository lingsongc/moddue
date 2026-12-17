// Web sidebar account button: the account picture, the email or "Not connected", and the sync status, opening the Account
// page. Compressed, it shows the picture alone, marked when sync needs attention, with the details in a tooltip.
import { useSyncExternalStore } from 'react';
import { Button } from 'react-aria-components';
import { User } from '@keyline-icons/react';
import { Tooltip } from '../../../shared/components/Tooltip/Tooltip';
import { syncPresentation, useSyncAnnouncement } from '../../../shared/features/account/components/syncStatusDisplay';
import { syncStatus } from '../../../shared/features/account/syncStatusStore';
import { useAccountConnection } from '../../../shared/features/account/useAccountConnection';
import styles from './SidebarAccountButton.module.css';

// `compressed` follows the sidebar's width; `labelsHidden` waits until it has finished shrinking, so the text isn't removed mid-animation.
type SidebarAccountButtonProps = { compressed: boolean; labelsHidden: boolean; current: boolean; onPress: () => void };

export function SidebarAccountButton({ compressed, labelsHidden, current, onPress }: SidebarAccountButtonProps) {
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
    <Tooltip label={presentation ? `${name} · ${presentation.label}` : name} placement="right" offset={12} isDisabled={!labelsHidden}>
      <Button className={styles.account} data-compressed={compressed} aria-label={label} aria-current={current ? 'page' : undefined} onPress={onPress}>
        <span className={styles.avatar} aria-hidden="true">
          {email ? email.charAt(0).toUpperCase() : <User size={20} />}
          {labelsHidden && attention && <span className={styles.mark} />}
        </span>
        {!labelsHidden && <span className={styles.text} aria-hidden="true">
          <span className={styles.name}>{name}</span>
          {presentation && StatusIcon && <span className={styles.status}><StatusIcon size={16} />{presentation.label}</span>}
        </span>}
      </Button>
    </Tooltip>
    {liveRegion}
  </>;
}
