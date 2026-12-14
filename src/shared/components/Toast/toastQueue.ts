// Toast queues, one for each screen position, and the function that shows a toast from anywhere, including outside React.
import { flushSync } from 'react-dom';
import { UNSTABLE_ToastQueue as ToastQueue } from 'react-aria-components';
import type { StatusTone } from '../StatusBadge/StatusBadge';

export type ToastPosition = `${'top' | 'bottom'}-${'left' | 'center' | 'right'}`;
export type ToastContent = { message: string; title?: string; tone?: StatusTone; action?: { label: string; onPress(): void } };
type ToastOptions = {
  position?: ToastPosition;
  /** Milliseconds before it closes by itself, or null to stay until closed. */
  duration?: number | null;
};

const defaultDuration = 6_000;
const actionDuration = 10_000;

export const toastQueues: Record<ToastPosition, ToastQueue<ToastContent>> = {
  'top-left': createQueue(), 'top-center': createQueue(), 'top-right': createQueue(),
  'bottom-left': createQueue(), 'bottom-center': createQueue(), 'bottom-right': createQueue(),
};

let defaultPosition: ToastPosition = 'bottom-right';

export function setDefaultToastPosition(position: ToastPosition): void {
  defaultPosition = position;
}

// Returns a function that closes this toast.
export function showToast(content: ToastContent, { position = defaultPosition, duration }: ToastOptions = {}): () => void {
  const queue = toastQueues[position];
  const timeout = duration === undefined ? content.action ? actionDuration : defaultDuration : duration ?? undefined;
  const key = queue.add(content, { timeout });
  return () => queue.close(key);
}

function createQueue(): ToastQueue<ToastContent> {
  return new ToastQueue<ToastContent>({
    maxVisibleToasts: 3,
    // React Aria removes a closed toast at once, so a view transition plays its exit and slides the others along.
    wrapUpdate: (update, action) => {
      if (action === 'add' || typeof document === 'undefined' || !('startViewTransition' in document)
        || matchMedia('(prefers-reduced-motion: reduce)').matches) { update(); return; }
      document.startViewTransition(() => flushSync(update)).ready.catch(() => {});
    },
  });
}
