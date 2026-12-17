// Account page shared by the web Account page and the app view's More: the account, optional feature tiles, settings and
// sync.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Calendar, Clock, LogOut, RefreshCw, SunMoon, User, X } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { FeatureTiles, type Feature } from '../../../components/FeatureTile/FeatureTile';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { ListGroup, ListRow } from '../../../components/ListRow/ListRow';
import { RadioGroup } from '../../../components/RadioGroup/RadioGroup';
import { setOngoingStatus, useOngoingStatus } from '../../../shell/ongoingPreference';
import { setThemeChoice, useThemeChoice, type ThemeChoice } from '../../../shell/themePreference';
import { setWeekStart, useWeekStart, type WeekStart } from '../../../shell/weekStartPreference';
import type { RecordCounts } from '../../../sync/drive/syncNow';
import { countLabel, joinLabels } from '../../../text/countLabel';
import type { SyncStatus } from '../syncStatus';
import { syncNow } from '../syncNowStore';
import { syncStatus } from '../syncStatusStore';
import { useGoogleAccountActions } from '../useGoogleAccountActions';
import { GoogleButton } from './GoogleButton';
import { DisconnectDialog } from './DisconnectDialog';
import styles from './AccountPage.module.css';

type AccountPageProps = { features?: Feature[]; presentation: Presentation };

const themeOptions: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
];

const weekStartOptions: { value: WeekStart; label: string }[] = [{ value: 'mon', label: 'Monday' }, { value: 'sun', label: 'Sunday' }];

const ongoingOptions: { value: 'on' | 'off'; label: string }[] = [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }];

export function AccountPage({ features, presentation }: AccountPageProps) {
  const account = useGoogleAccountActions();
  const { state, pending } = account;
  const status = useSyncExternalStore(syncStatus.subscribe, syncStatus.getState);
  const theme = useThemeChoice();
  const weekStart = useWeekStart();
  const ongoing = useOngoingStatus();
  const name = useRef<HTMLHeadingElement>(null);
  const acted = useRef(false);
  const linked = state.status === 'connected' || state.status === 'reconnect' ? state.account : null;
  const error = state.status === 'loading' ? undefined : state.error;

  // When the button or row the user pressed disappears, keep focus on the page instead of losing it.
  useEffect(() => {
    if (!acted.current) return;
    if (document.activeElement === document.body) name.current?.focus();
    if (pending === null) acted.current = false;
  }, [state.status, pending]);
  const act = (action: () => Promise<void> | void) => () => { acted.current = true; void action(); };

  return <div className={styles.page}><div className={styles.layout}>
    <div className={styles.account}>
      <section className={styles.header} aria-labelledby="account-name">
        <span className={styles.avatar} aria-hidden="true">{linked ? linked.email.charAt(0).toUpperCase() : <User size={40} />}</span>
        <div className={styles.identity}>
          <h2 ref={name} id="account-name" tabIndex={-1}>
            {state.status === 'loading' ? 'Checking account…' : linked ? linked.email : 'Not connected'}
          </h2>
          <p>{statusLine(status, Boolean(linked))}</p>
        </div>
        {state.status === 'disconnected' && <div className={styles.headerAction}><GoogleButton onPress={act(account.connect)} isPending={pending === 'connect'} /></div>}
        {state.status === 'reconnect' && <div className={styles.headerAction}><Button onPress={act(account.connect)} isPending={pending === 'connect'}
          isDisabled={pending === 'disconnect' || pending === 'final-sync'}>Reconnect</Button></div>}
      </section>
      <div role="status" aria-live="polite" className={styles.notices}>
        {error && <InlineNotice tone="error">{error}</InlineNotice>}
        {account.syncedFirst && state.status === 'disconnected' && <InlineNotice tone="success">Disconnected. Everything on this device was synced first.</InlineNotice>}
      </div>
    </div>
    <div className={styles.actions}>
      {features && features.length > 0 && <section className={styles.features} aria-labelledby="account-features">
        <h2 id="account-features" className={styles.groupTitle}>Features</h2>
        <FeatureTiles features={features} />
      </section>}
      <ListGroup title="Settings">
        <ChoiceRow icon={<SunMoon size={20} />} label="Theme" options={themeOptions} value={theme} onChange={setThemeChoice} presentation={presentation} />
        <ChoiceRow icon={<Calendar size={20} />} label="Week starts on" options={weekStartOptions} value={weekStart} onChange={setWeekStart} presentation={presentation} />
        <ChoiceRow icon={<Clock size={20} />} label="Ongoing status" options={ongoingOptions} value={ongoing ? 'on' : 'off'}
          onChange={choice => setOngoingStatus(choice === 'on')} presentation={presentation} />
      </ListGroup>
      {linked && <SyncRows canSync={state.status === 'connected'} disconnecting={pending === 'final-sync' || pending === 'disconnect'}
        connecting={pending === 'connect'} onDisconnect={act(account.disconnect)} />}
    </div>
    <DisconnectDialog result={account.unsynced} onRetry={act(account.retry)} onCancel={account.cancelDisconnect}
      onDisconnect={act(account.disconnectAnyway)} />
  </div></div>;
}

// A setting's row, which opens its choices and closes them once one is picked.
function ChoiceRow<T extends string>({ icon, label, options, value, onChange, presentation }: {
  icon: ReactNode;
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
  presentation: Presentation;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <ListRow icon={icon} label={label} value={options.find(option => option.value === value)?.label} opens onPress={() => setOpen(true)} />
    <DialogOrSheet presentation={presentation} isOpen={open} onOpenChange={setOpen} title={label}
      headerActions={<Button variant="plain" iconOnly icon={<X size={16} />} aria-label="Close" expandTouchTarget onPress={() => setOpen(false)} />}>
      <RadioGroup label={label} isLabelHidden options={options} value={value} isRequired={false} onChange={chosen => {
        const choice = options.find(option => option.value === chosen);
        if (choice) onChange(choice.value);
        setOpen(false);
      }} />
    </DialogOrSheet>
  </>;
}

function SyncRows({ canSync, disconnecting, connecting, onDisconnect }: {
  canSync: boolean;
  disconnecting: boolean;
  connecting: boolean;
  onDisconnect: () => void;
}) {
  const state = useSyncExternalStore(syncNow.subscribe, syncNow.getState);
  const offering = state.status === 'merge-offer';
  const heading = useRef<HTMLHeadingElement>(null);
  const wasOffering = useRef(offering);

  // When the offer's buttons disappear, focus moves to the Sync title instead of being lost.
  useEffect(() => {
    if (wasOffering.current && !offering && document.activeElement === document.body) heading.current?.focus();
    wasOffering.current = offering;
  }, [offering]);

  return <>
    <ListGroup title="Sync" headingRef={heading}>
      {!offering && <ListRow icon={<RefreshCw size={20} />} label="Sync now" value={canSync ? undefined : 'Reconnect to sync'}
        isPending={state.status === 'running'} isDisabled={!canSync} onPress={() => void syncNow.sync()} />}
      <ListRow icon={<LogOut size={20} />} label={disconnecting ? 'Syncing before disconnecting…' : 'Disconnect'} tone="destructive"
        isPending={disconnecting} isDisabled={connecting} onPress={onDisconnect} />
    </ListGroup>
    <div role="status" aria-live="polite" className={styles.syncResult}>
      {state.status === 'merge-offer' && <>
        <p>This Google account already has data from another device.</p>
        <p>
          {records(state.local)} on this device
          {state.cloud !== null && ` · ${records(state.cloud)} in this Google account`}
        </p>
        <p>Merging adds this device’s tasks and Handbooks to the account. Nothing is removed.</p>
      </>}
      {state.status === 'done' && <>
        <p>Synced. Sent {state.published}, received {state.received}. {records(state.local)} on this device.</p>
        {state.more && <p>There’s more to sync. Press Sync now again.</p>}
        {state.attention > 0 && <p>{countLabel(state.attention, 'cloud file was', 'cloud files were')} set aside and kept for review.</p>}
        {state.tooLarge > 0 && <p>{state.tooLarge === 1
          ? '1 item on this device is too large to sync. It stays on this device.'
          : `${state.tooLarge} items on this device are too large to sync. They stay on this device.`}</p>}
      </>}
      {state.status === 'paused' && <p>Syncing is paused. Your data stays on this device. Press Sync now to choose again.</p>}
      {state.status === 'error' && <InlineNotice tone="error">{state.message}</InlineNotice>}
    </div>
    {state.status === 'merge-offer' && <div className={styles.mergeActions}>
      <Button onPress={() => void syncNow.merge(state.claimId)} isDisabled={!canSync}>Merge and sync</Button>
      <Button variant="outline" onPress={() => syncNow.cancelMerge()}>Cancel</Button>
    </div>}
  </>;
}

function statusLine(status: SyncStatus, linked: boolean): string {
  if (!linked || status.kind === 'local') return 'Everything stays on this device.';
  switch (status.kind) {
    case 'loading': return 'Checking sync…';
    case 'syncing': return 'Syncing…';
    case 'synced': return 'Synced';
    case 'unsynced': return status.reason === 'reconnect' ? 'Google access has ended. Reconnect to sync.'
      : status.reason === 'failed' ? 'The last sync didn’t finish.' : 'Changes waiting to sync';
  }
}

const records = ({ tasks, events, handbooks }: RecordCounts) =>
  joinLabels([countLabel(tasks, 'task', 'tasks'), countLabel(events, 'event', 'events'), countLabel(handbooks, 'Handbook', 'Handbooks')]);
