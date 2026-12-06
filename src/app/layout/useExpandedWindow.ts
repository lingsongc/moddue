// Whether the window is expanded (840px and wider), where the app view swaps its bottom bar for the navigation rail.
import { useSyncExternalStore } from 'react';

const expandedQuery = '(min-width: 840px)';

function subscribe(onChange: () => void) {
  const query = matchMedia(expandedQuery);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function useExpandedWindow(): boolean {
  return useSyncExternalStore(subscribe, () => matchMedia(expandedQuery).matches);
}
