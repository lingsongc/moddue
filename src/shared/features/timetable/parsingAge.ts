// Whether the user has confirmed on this device that they are 18 or older, which reading a timetable image needs because
// the reading model's terms are for people aged 18 and over. The answer is kept in this browser or app only and is
// never sent anywhere.
const storageKey = 'moddue-parsing-age';
// Holds an answer storage refused, so it stays while this page is open.
let unsaved: boolean | null = null;

export function loadAdultConfirmed(): boolean {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored !== null) return stored === 'adult';
  } catch {
    // Storage can't be read; fall back to this page's answer.
  }
  return unsaved ?? false;
}

export function saveAdultConfirmed(confirmed: boolean): void {
  unsaved = confirmed;
  try {
    if (confirmed) localStorage.setItem(storageKey, 'adult');
    else localStorage.removeItem(storageKey);
  } catch {
    // Kept for this page only.
  }
}
