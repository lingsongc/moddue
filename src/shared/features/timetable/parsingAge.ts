// The user's answer to whether they are 18 or older, asked once on each device before the first timetable reading,
// because the reading model's terms are for people aged 18 and over. Under 18 leaves manual entry only. The answer is
// kept in this browser or app only and is never sent anywhere.
export type ParsingAge = 'adult' | 'under18';

const storageKey = 'moddue-parsing-age';
// Holds an answer storage refused, so it isn't asked again while this page is open.
let unsaved: ParsingAge | null = null;

export function loadParsingAge(): ParsingAge | null {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored === 'adult' || stored === 'under18') return stored;
  } catch {
    // Storage can't be read; fall back to this page's answer.
  }
  return unsaved;
}

export function saveParsingAge(age: ParsingAge): void {
  unsaved = age;
  try {
    localStorage.setItem(storageKey, age);
  } catch {
    // Kept for this page only.
  }
}
