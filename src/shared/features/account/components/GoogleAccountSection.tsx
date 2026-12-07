// Google account section on the web Account page and the app More page: connection status with Connect, Reconnect, and Disconnect after a final sync.
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { appDatabase } from '../../../data/appDatabase';
import { countPendingUploads } from '../../../sync/localRecords';
import { accountConnection } from '../accountConnectionStore';
import { runFinalSync, type FinalSyncResult } from '../finalSync';
import { syncNow } from '../syncNowStore';
import { useAccountConnection } from '../useAccountConnection';
import { DisconnectDialog } from './DisconnectDialog';
import styles from './AccountSection.module.css';

export function GoogleAccountSection() {
  const { state, connect, disconnect } = useAccountConnection();
  const [pending, setPending] = useState<'connect' | 'final-sync' | 'disconnect' | null>(null);
  const [unsynced, setUnsynced] = useState<Extract<FinalSyncResult, { ok: false }> | null>(null);
  const [syncedFirst, setSyncedFirst] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const section = useRef<HTMLElement>(null);
  const actedFromSection = useRef(false);

  // When the pressed button disappears, keep focus in the section instead of losing it to the page.
  useEffect(() => {
    if (!actedFromSection.current || section.current?.contains(document.activeElement)) return;
    actedFromSection.current = false;
    heading.current?.focus();
  }, [state.status, pending]);

  async function run(action: 'connect' | 'disconnect') {
    actedFromSection.current = true;
    setSyncedFirst(false);
    setPending(action);
    try {
      await (action === 'connect' ? connect() : disconnect());
    } finally {
      setPending(null);
    }
  }

  async function disconnectAfterSync() {
    actedFromSection.current = true;
    setUnsynced(null);
    setSyncedFirst(false);
    setPending('final-sync');
    try {
      const result = await runFinalSync({
        sync: syncNow, pendingUploads: () => appDatabase.run(countPendingUploads), canSync: () => accountConnection.grant() !== null,
      });
      if (!result.ok) { setUnsynced(result); return; }
      await disconnect();
      setSyncedFirst(accountConnection.getState().status === 'disconnected');
    } finally {
      setPending(null);
    }
  }

  async function retry() {
    const reconnect = unsynced?.reason === 'reconnect' || accountConnection.grant() === null;
    setUnsynced(null);
    if (reconnect) await run('connect');
    if (accountConnection.grant()) await disconnectAfterSync();
  }

  function disconnectAnyway() {
    setUnsynced(null);
    void run('disconnect');
  }

  const account = state.status === 'connected' || state.status === 'reconnect' ? state.account : null;
  const error = state.status === 'loading' ? undefined : state.error;

  return (
    <section ref={section} aria-labelledby="google-account-heading" className={styles.section}>
      <h2 ref={heading} id="google-account-heading" tabIndex={-1}>Google account</h2>
      <p>
        {state.status === 'loading' && 'Checking account…'}
        {state.status === 'disconnected' && 'Not connected. Everything stays on this device.'}
        {state.status === 'connected' && `Connected as ${state.account.email}.`}
        {state.status === 'reconnect' && `Connected as ${state.account.email}. Google access has ended; reconnect to sync.`}
      </p>
      <div role="status" aria-live="polite">
        {error && <InlineNotice tone="error">{error}</InlineNotice>}
        {syncedFirst && state.status === 'disconnected' && <InlineNotice tone="success">Disconnected. Everything on this device was synced first.</InlineNotice>}
      </div>
      {state.status !== 'loading' && <div className={styles.actions}>
        {state.status !== 'connected' && <Button onPress={() => void run('connect')}
          isPending={pending === 'connect'} isDisabled={pending === 'disconnect' || pending === 'final-sync'}>
          {account ? 'Reconnect' : 'Connect Google'}
        </Button>}
        {account && <Button variant="outline" onPress={() => void disconnectAfterSync()}
          isPending={pending === 'disconnect' || pending === 'final-sync'} isDisabled={pending === 'connect'}>
          {pending === 'final-sync' ? 'Syncing before disconnecting…' : 'Disconnect'}
        </Button>}
      </div>}
      <DisconnectDialog result={unsynced} onRetry={() => void retry()} onCancel={() => setUnsynced(null)} onDisconnect={disconnectAnyway} />
    </section>
  );
}
