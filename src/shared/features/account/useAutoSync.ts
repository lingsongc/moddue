// Starts automatic sync while the app shell is mounted.
import { useEffect } from 'react';

export function useAutoSync() {
  useEffect(() => {
    let stop: (() => void) | undefined;
    let active = true;
    void import('./autoSyncStore').then(({ startAutoSync }) => {
      if (active) stop = startAutoSync();
    }).catch(() => { console.warn('Automatic sync could not start'); });
    return () => { active = false; stop?.(); };
  }, []);
}
