// What image parsing keeps on this device only: the 18-or-older tick, a random device ID for the daily limits, and the
// last result until it is saved or discarded. Each falls back to this page's memory when storage refuses.
import * as v from 'valibot';
import { parsingDraftSchema, type ParsingDraft } from './parsingContract';

const ageKey = 'moddue-parsing-age';
const deviceIdKey = 'moddue-parsing-device-id';
const pendingKey = 'moddue-pending-timetable-parse';
const pendingSchema = v.object({ handbookId: v.string(), draft: parsingDraftSchema });
// Values storage refused, so they stay the same while this page is open.
let unsavedAge: boolean | null = null;
let unsavedDeviceId: string | null = null;

export function loadAdultConfirmed(): boolean {
  try {
    const stored = localStorage.getItem(ageKey);
    if (stored !== null) return stored === 'adult';
  } catch {
    // Storage can't be read; fall back to this page's answer.
  }
  return unsavedAge ?? false;
}

export function saveAdultConfirmed(confirmed: boolean): void {
  unsavedAge = confirmed;
  try {
    if (confirmed) localStorage.setItem(ageKey, 'adult');
    else localStorage.removeItem(ageKey);
  } catch {
    // Kept for this page only.
  }
}

export function parsingDeviceId(): string {
  try {
    const stored = localStorage.getItem(deviceIdKey);
    if (stored) return stored;
    const created = unsavedDeviceId ?? crypto.randomUUID();
    localStorage.setItem(deviceIdKey, created);
    unsavedDeviceId = null;
    return created;
  } catch {
    unsavedDeviceId ??= crypto.randomUUID();
    return unsavedDeviceId;
  }
}

// The pending result belongs to one Handbook and is untrusted when read back.
export function savePendingParse(handbookId: string, draft: ParsingDraft): boolean {
  try {
    localStorage.setItem(pendingKey, JSON.stringify({ handbookId, draft }));
    return true;
  } catch {
    return false;
  }
}

export function loadPendingParse(handbookId: string): ParsingDraft | null {
  try {
    const stored = localStorage.getItem(pendingKey);
    if (!stored) return null;
    const result = v.safeParse(pendingSchema, JSON.parse(stored));
    return result.success && result.output.handbookId === handbookId ? result.output.draft : null;
  } catch {
    return null;
  }
}

export function clearPendingParse(): void {
  try {
    localStorage.removeItem(pendingKey);
  } catch {
    // Nothing was stored that could be removed.
  }
}
