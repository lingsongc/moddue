// Whether the window is wide (840px and wider): the one boundary between each view's narrow and wide layouts.
import { useSyncExternalStore } from 'react';

const wideQuery = '(min-width: 840px)';

function subscribe(onChange: () => void) {
  const query = matchMedia(wideQuery);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function useWideWindow(): boolean {
  return useSyncExternalStore(subscribe, () => matchMedia(wideQuery).matches);
}
