// The app view's current layout: the bottom bar layout, or the wide layout with the navigation rail.
import { useWideWindow } from '../../shared/shell/useWideWindow';

export type AppLayout = 'app' | 'wide-app';

export function useAppLayout(): AppLayout {
  return useWideWindow() ? 'wide-app' : 'app';
}
