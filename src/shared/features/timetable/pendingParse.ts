// The last timetable read from an image, kept on this device until its classes are saved or discarded, so a reload
// doesn't waste one of the day's reads. It belongs to one Handbook and is untrusted when read back.
import * as v from 'valibot';
import { parsingDraftSchema, type ParsingDraft } from './parsingDraft';

const storageKey = 'moddue-pending-timetable-parse';
const storedSchema = v.object({ handbookId: v.string(), draft: parsingDraftSchema });

export function savePendingParse(handbookId: string, draft: ParsingDraft): boolean {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ handbookId, draft }));
    return true;
  } catch {
    return false;
  }
}

export function loadPendingParse(handbookId: string): ParsingDraft | null {
  try {
    const stored = localStorage.getItem(storageKey);
    if (!stored) return null;
    const result = v.safeParse(storedSchema, JSON.parse(stored));
    return result.success && result.output.handbookId === handbookId ? result.output.draft : null;
  } catch {
    return null;
  }
}

export function clearPendingParse(): void {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // Nothing was stored that could be removed.
  }
}
