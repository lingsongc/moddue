// Registers the web view's service worker as soon as the page starts, so even a first visit that ends on the welcome page
// leaves the app on the device for offline use, and tells subscribers when a new version is waiting.
import { registerSW } from 'virtual:pwa-register';

let ready = false;
const listeners = new Set<() => void>();
const update = registerSW({
  onNeedRefresh() {
    ready = true;
    listeners.forEach(listener => listener());
  },
});

export const appUpdate = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  isReady: () => ready,
  // Switches to the waiting version and reloads the page.
  apply: () => update(true),
};
