// React hook that follows the page's Google account connection state.
import { useSyncExternalStore } from 'react';
import { accountConnection } from './accountConnectionStore';

export function useAccountConnection() {
  const state = useSyncExternalStore(accountConnection.subscribe, accountConnection.getState);
  return { state, connect: accountConnection.connect, disconnect: accountConnection.disconnect };
}
