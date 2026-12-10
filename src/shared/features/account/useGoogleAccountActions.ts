// Google account actions for the Account page: Connect or Reconnect, and Disconnect after a final sync, which offers to
// try again, cancel or disconnect anyway when that sync doesn't finish.
import { useState } from 'react';
import { appDatabase } from '../../data/appDatabase';
import { countPendingUploads } from '../../sync/localRecords';
import { accountConnection } from './accountConnectionStore';
import { runFinalSync, type FinalSyncResult } from './finalSync';
import { syncNow } from './syncNowStore';
import { useAccountConnection } from './useAccountConnection';

export type AccountPending = 'connect' | 'final-sync' | 'disconnect' | null;

export function useGoogleAccountActions() {
  const { state, connect, disconnect } = useAccountConnection();
  const [pending, setPending] = useState<AccountPending>(null);
  const [unsynced, setUnsynced] = useState<Extract<FinalSyncResult, { ok: false }> | null>(null);
  const [syncedFirst, setSyncedFirst] = useState(false);

  async function run(action: 'connect' | 'disconnect') {
    setSyncedFirst(false);
    setPending(action);
    try {
      await (action === 'connect' ? connect() : disconnect());
    } finally {
      setPending(null);
    }
  }

  async function disconnectAfterSync() {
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

  return {
    state,
    pending,
    unsynced,
    syncedFirst,
    connect: () => run('connect'),
    disconnect: disconnectAfterSync,
    retry,
    disconnectAnyway: () => { setUnsynced(null); void run('disconnect'); },
    cancelDisconnect: () => setUnsynced(null),
  };
}
