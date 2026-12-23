// Starts the page's automatic sync: on open, on (re)connecting Google, when the app returns to the foreground, comes back online or joins Wi‑Fi, when File transfers changes, and after local task, event, Handbook, timetable, file, folder and note saves; an open merge offer or a cancelled merge holds it until the user acts, and disconnecting clears the pause.
import { subscribeTransferPreference } from '../../shell/devicePreferences';
import { createAutoSync } from '../../sync/drive/autoSync';
import { onConnectionChange } from '../files/transfers/connection';
import { academicRepository } from '../academic/data-access/academicStore';
import { eventRepository } from '../events/data-access/eventStore';
import { attachmentRepository, linkRepository } from '../files/data-access/attachmentStore';
import { folderRepository, itemMover, noteRepository } from '../notes/data-access/noteStore';
import { taskRepository } from '../tasks/data-access/taskStore';
import { accountConnection } from './accountConnectionStore';
import { syncNow } from './syncNowStore';

export function startAutoSync(): () => void {
  const autoSync = createAutoSync({
    sync: syncNow,
    canSync: () => navigator.onLine !== false && accountConnection.grant() !== null
      && syncNow.getState().status !== 'paused' && syncNow.getState().status !== 'merge-offer',
  });

  let connected = accountConnection.getState().status === 'connected';
  const unsubscribeAccount = accountConnection.subscribe(() => {
    const status = accountConnection.getState().status;
    const nowConnected = status === 'connected';
    if (status === 'disconnected') syncNow.reset();
    if (nowConnected && !connected) autoSync.request();
    connected = nowConnected;
  });
  const unsubscribeSaves = taskRepository.subscribeSaves(autoSync.requestAfterSave);
  const unsubscribeEventSaves = eventRepository.subscribeSaves(autoSync.requestAfterSave);
  const unsubscribeAcademicSaves = academicRepository.subscribeSaves(autoSync.requestAfterSave);
  const unsubscribeFileSaves = attachmentRepository.subscribeSaves(autoSync.requestAfterSave);
  const unsubscribeLinkSaves = linkRepository.subscribeSaves(autoSync.requestAfterSave);
  const unsubscribeFolderSaves = folderRepository.subscribeSaves(autoSync.requestAfterSave);
  const unsubscribeMoves = itemMover.subscribeSaves(autoSync.requestAfterSave);
  const unsubscribeNoteSaves = noteRepository.subscribeSaves(autoSync.requestAfterSave);
  // Coming back may also let Android renew access that lapsed while the app was away or offline.
  const resume = () => { void accountConnection.renewIfNeeded(); autoSync.request(); };
  const foreground = () => { if (document.visibilityState === 'visible') resume(); };
  window.addEventListener('online', resume);
  // Joining Wi‑Fi lets uploads that waited for it go ahead.
  const unsubscribeConnection = onConnectionChange(type => { if (type === 'wifi') autoSync.request(); });
  const unsubscribeTransfers = subscribeTransferPreference(autoSync.request);
  document.addEventListener('visibilitychange', foreground);
  autoSync.request();

  return () => {
    autoSync.stop();
    unsubscribeAccount();
    unsubscribeSaves();
    unsubscribeEventSaves();
    unsubscribeAcademicSaves();
    unsubscribeFileSaves();
    unsubscribeLinkSaves();
    unsubscribeFolderSaves();
    unsubscribeNoteSaves();
    unsubscribeMoves();
    window.removeEventListener('online', resume);
    unsubscribeConnection();
    unsubscribeTransfers();
    document.removeEventListener('visibilitychange', foreground);
  };
}
