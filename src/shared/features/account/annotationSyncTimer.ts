// Asks for a sync of saved annotations with the notes' times: once drawing has paused for a while or gone on long enough, and at
// once when the PDF is closed or the app is hidden.
import { uploadIdleMs, uploadMaxWaitMs } from '../../sync/notes/noteVersionStore';
import { createNoteSyncTimer } from '../notes/noteSyncTimer';

export function createAnnotationSyncTimer({ request, isHidden }: { request: () => void; isHidden: () => boolean }) {
  let waiting = false;
  const ask = () => {
    if (!waiting) return;
    waiting = false;
    request();
  };
  const timer = createNoteSyncTimer({ request: ask, idleMs: uploadIdleMs, maxWaitMs: uploadMaxWaitMs });
  const left = () => { timer.stop(); ask(); };
  return {
    /** This page saved annotations. The last ones can be saved just after the app is hidden, and then nothing is left to wait for. */
    saved() {
      waiting = true;
      if (isHidden()) left(); else timer.edited();
    },
    /** The PDF was closed or the app hidden. */
    left,
    stop: timer.stop,
  };
}
