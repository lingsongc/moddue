// A random ID this device sends with each parsing request, so the service can limit a device's daily parses without
// signing in. It is not tied to any account and is kept in this browser or app only.
const storageKey = 'moddue-parsing-device-id';
// Holds an ID storage refused, so it still stays the same while this page is open.
let unsaved: string | null = null;

export function parsingDeviceId(): string {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored) return stored;
    const created = unsaved ?? crypto.randomUUID();
    localStorage.setItem(storageKey, created);
    unsaved = null;
    return created;
  } catch {
    unsaved ??= crypto.randomUUID();
    return unsaved;
  }
}
