// Starts the page's automatic sync: on open, on (re)connecting Google, when the app returns to the foreground, comes back online or joins Wi‑Fi, when File transfers changes, and after local task, event, Handbook, timetable, file, folder and note saves, once a note's text is due to upload or the note is left, and once drawing on a PDF pauses or the PDF is left; an open merge offer or a cancelled merge holds it until the user acts, and disconnecting clears the pause. It also keeps file lists up to date with the files in notes' text.
import { appDatabase, appDatabaseName } from '../../data/appDatabase';
import { subscribeToChanges } from '../../data/changeNotifications';
import { subscribeTransferPreference } from '../../shell/devicePreferences';
import { createAutoSync } from '../../sync/drive/autoSync';
import { countWaitingNotes } from '../../sync/localRecords';
import { uploadIdleMs, uploadMaxWaitMs } from '../../sync/notes/noteVersionStore';
import { onConnectionChange } from '../files/transfers/connection';
import { academicRepository } from '../academic/data-access/academicStore';
import { eventRepository } from '../events/data-access/eventStore';
import { attachmentRepository, linkRepository } from '../files/data-access/attachmentStore';
import { announceNoteText, folderRepository, itemMover, noteRepository, noteTextStore, noteVersionStore, onNoteTextChange } from '../notes/data-access/noteStore';
import { watchNoteFiles } from '../notes/data-access/watchNoteFiles';
import { recoverUnsaved } from '../notes/data-access/unsavedText';
import { createNoteSyncTimer } from '../notes/noteSyncTimer';
import { annotationRepository } from '../pdf/data-access/annotationStore';
import { taskRepository } from '../tasks/data-access/taskStore';
import { accountConnection } from './accountConnectionStore';
import { createAnnotationSyncTimer } from './annotationSyncTimer';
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
  // Every tab hears saved and received text, so a tab closed while typing leaves another to ask; only waiting text needs a run.
  const whenTextWaits = (action: () => void) => { void appDatabase.run(countWaitingNotes).then(count => { if (count > 0) action(); }).catch(() => {}); };
  const noteTimer = createNoteSyncTimer({ request: () => whenTextWaits(autoSync.request), idleMs: uploadIdleMs, maxWaitMs: uploadMaxWaitMs });
  const unsubscribeText = onNoteTextChange(noteTimer.edited);
  const stopWatchingFiles = watchNoteFiles();
  const unsubscribeReleases = noteTextStore.subscribeReleases(autoSync.request);
  // Text typed just before the app was last closed isn't due when it opens, and its last edits may still need saving.
  void recoverUnsaved(noteTextStore).catch(() => []).then(noteIds => { noteIds.forEach(announceNoteText); whenTextWaits(noteTimer.edited); });
  const annotationTimer = createAnnotationSyncTimer({ request: autoSync.request, isHidden: () => document.visibilityState === 'hidden' });
  const unsubscribeAnnotationSaves = annotationRepository.subscribeSaves(annotationTimer.saved);
  // Announced when a PDF closes after a change. Another tab with unsent drawing hears it too and asks early, which does no harm.
  const unsubscribePdfClosed = subscribeToChanges(appDatabaseName, topic => { if (topic === 'annotations') annotationTimer.left(); });
  // Versions no history lists any more take up space on this device.
  void noteVersionStore.tidy().catch(() => {});
  // Coming back may also let Android renew access that lapsed while the app was away or offline.
  const resume = () => { void accountConnection.renewIfNeeded(); autoSync.request(); };
  const visibilityChanged = () => { if (document.visibilityState === 'visible') resume(); else annotationTimer.left(); };
  window.addEventListener('online', resume);
  // Joining Wi‑Fi lets uploads that waited for it go ahead.
  const unsubscribeConnection = onConnectionChange(type => { if (type === 'wifi') autoSync.request(); });
  const unsubscribeTransfers = subscribeTransferPreference(autoSync.request);
  document.addEventListener('visibilitychange', visibilityChanged);
  autoSync.request();

  return () => {
    autoSync.stop();
    noteTimer.stop();
    annotationTimer.stop();
    unsubscribeAnnotationSaves();
    unsubscribePdfClosed();
    unsubscribeText();
    stopWatchingFiles();
    unsubscribeReleases();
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
    document.removeEventListener('visibilitychange', visibilityChanged);
  };
}
