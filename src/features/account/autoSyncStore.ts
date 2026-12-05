// Starts the page's automatic sync: on open, on (re)connecting Google, when the app returns to the foreground or comes back online, and after local task saves.
import { createAutoSync } from '../../sync/drive/autoSync';
import { taskRepository } from '../tasks/data-access/taskStore';
import { accountConnection } from './accountConnectionStore';
import { syncNow } from './syncNowStore';

export function startAutoSync(): () => void {
  const autoSync = createAutoSync({
    sync: syncNow,
    canSync: () => navigator.onLine !== false && accountConnection.grant() !== null,
  });

  let connected = accountConnection.getState().status === 'connected';
  const unsubscribeAccount = accountConnection.subscribe(() => {
    const nowConnected = accountConnection.getState().status === 'connected';
    if (nowConnected && !connected) autoSync.request();
    connected = nowConnected;
  });
  const unsubscribeSaves = taskRepository.subscribeSaves(autoSync.requestAfterSave);
  const foreground = () => { if (document.visibilityState === 'visible') autoSync.request(); };
  window.addEventListener('online', autoSync.request);
  document.addEventListener('visibilitychange', foreground);
  autoSync.request();

  return () => {
    autoSync.stop();
    unsubscribeAccount();
    unsubscribeSaves();
    window.removeEventListener('online', autoSync.request);
    document.removeEventListener('visibilitychange', foreground);
  };
}
