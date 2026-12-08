// Sync section on the web Account page and the app More page: the Sync now button, the result of the last run, and the merge offer when this device and the account both have data.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { RecordCounts } from '../../../sync/drive/syncNow';
import { countLabel } from '../../../text/countLabel';
import { syncNow } from '../syncNowStore';
import styles from './AccountSection.module.css';

export function SyncNowSection({ canSync }: { canSync: boolean }) {
  const state = useSyncExternalStore(syncNow.subscribe, syncNow.getState);
  const heading = useRef<HTMLHeadingElement>(null);
  const section = useRef<HTMLElement>(null);
  const offering = state.status === 'merge-offer';
  const wasOffering = useRef(offering);

  // When the offer's buttons disappear, keep focus in the section instead of losing it to the page.
  useEffect(() => {
    if (wasOffering.current && !offering && !section.current?.contains(document.activeElement)) heading.current?.focus();
    wasOffering.current = offering;
  }, [offering]);

  return (
    <section ref={section} aria-labelledby="sync-heading" className={styles.section}>
      <h2 ref={heading} id="sync-heading" tabIndex={-1}>Sync</h2>
      {!offering && <div className={styles.actions}>
        <Button onPress={() => void syncNow.sync()} isPending={state.status === 'running'} isDisabled={!canSync}
          aria-describedby={canSync ? undefined : 'sync-help'}>
          Sync now
        </Button>
      </div>}
      {!canSync && <p id="sync-help">Reconnect to sync.</p>}
      <div role="status" aria-live="polite">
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
      {state.status === 'merge-offer' && <div className={styles.actions}>
        <Button onPress={() => void syncNow.merge(state.claimId)} isDisabled={!canSync}>Merge and sync</Button>
        <Button variant="outline" onPress={() => syncNow.cancelMerge()}>Cancel</Button>
      </div>}
    </section>
  );
}

const records = ({ tasks, handbooks }: RecordCounts) =>
  `${countLabel(tasks, 'task', 'tasks')} and ${countLabel(handbooks, 'Handbook', 'Handbooks')}`;
