// Sync section on the More page: the Sync now button and the result of the last run.
import { useSyncExternalStore } from 'react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { syncNow } from '../syncNowStore';
import styles from './GoogleAccountSection.module.css';

export function SyncNowSection({ canSync }: { canSync: boolean }) {
  const state = useSyncExternalStore(syncNow.subscribe, syncNow.getState);

  return (
    <section aria-labelledby="sync-heading" className={styles.section}>
      <h2 id="sync-heading">Sync</h2>
      <div className={styles.actions}>
        <Button onPress={() => void syncNow.sync()} isPending={state.status === 'running'} isDisabled={!canSync}
          aria-describedby={canSync ? undefined : 'sync-help'}>
          Sync now
        </Button>
      </div>
      {!canSync && <p id="sync-help">Reconnect to sync.</p>}
      <div role="status" aria-live="polite">
        {state.status === 'done' && <>
          <p>Synced. Sent {state.published}, received {state.received}. {state.localTasks} tasks on this device.</p>
          {state.more && <p>There’s more to sync. Press Sync now again.</p>}
          {state.attention > 0 && <p>{state.attention} cloud files were set aside and kept for review.</p>}
        </>}
        {state.status === 'error' && <InlineNotice tone="error">{state.message}</InlineNotice>}
      </div>
    </section>
  );
}
