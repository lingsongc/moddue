// The web view's current layout: the wide layout, or the narrow layout with the sidebar always compressed.
import { useWideWindow } from '../../shared/shell/useWideWindow';

export type WebLayout = 'web' | 'narrow-web';

export function useWebLayout(): WebLayout {
  return useWideWindow() ? 'web' : 'narrow-web';
}
