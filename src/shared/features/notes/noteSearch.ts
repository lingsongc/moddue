// Keyword search over names and note text: how text is compared, whether it has every word searched for, and the words
// found marked in a name or in the piece of a note's text to show.

/** A note's text on one line: as written, and as compared. */
export type SearchText = { plain: string; folded: string };
export type MarkedPart = { text: string; isMatch: boolean };

const excerptLength = 90;
const leadIn = 30;

/** Ignores case, and treats forms such as full-width letters and ligatures as the ordinary ones. */
export const foldText = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');

export const searchWords = (query: string): string[] => [...new Set(foldText(query).split(' ').filter(Boolean))];

export const hasWords = (folded: string, words: readonly string[]) => words.every(word => folded.includes(word));

export function searchText(text: string): SearchText {
  const plain = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  return { plain, folded: foldText(plain) };
}

/** A whole name with the words found in it marked. */
export function markName(name: string, words: readonly string[]): MarkedPart[] {
  const text = searchText(name);
  return markBetween(text, words, 0, text.plain.length);
}

/** About 90 characters around the first word found; null when the text has none of them. */
export function excerptOf(text: SearchText, words: readonly string[]): MarkedPart[] | null {
  const { plain, folded } = text;
  const found = words.map(word => folded.indexOf(word)).filter(at => at >= 0);
  if (found.length === 0) return null;
  const first = positions(plain, folded)(Math.min(...found));
  const start = wordStart(plain, Math.max(0, first - leadIn), first);
  const end = wordEnd(plain, Math.min(plain.length, start + excerptLength));
  return markBetween(text, words, start, end);
}

// Leaves out what is before start and after end, with … in its place.
function markBetween({ plain, folded }: SearchText, words: readonly string[], start: number, end: number): MarkedPart[] {
  const inPlain = positions(plain, folded);
  const matches: { from: number; to: number }[] = [];
  for (const word of words) {
    for (let at = folded.indexOf(word); at >= 0 && inPlain(at) < end; at = folded.indexOf(word, at + word.length)) {
      matches.push({ from: inPlain(at), to: Math.min(end, Math.max(inPlain(at) + 1, inPlain(at + word.length))) });
    }
  }
  const parts: MarkedPart[] = [];
  const add = (text: string, isMatch: boolean) => {
    const last = parts.at(-1);
    if (last?.isMatch === isMatch) last.text += text;
    else if (text) parts.push({ text, isMatch });
  };
  let at = start;
  if (start > 0) add('…', false);
  for (const { from, to } of matches.sort((a, b) => a.from - b.from)) {
    if (to <= at) continue;
    add(plain.slice(at, Math.max(at, from)), false);
    add(plain.slice(Math.max(at, from), to), true);
    at = to;
  }
  add(plain.slice(at, end), false);
  if (end < plain.length) add('…', false);
  return parts;
}

// Folding can change a text's length, as when a ligature becomes two letters, so places are then counted letter by letter.
function positions(plain: string, folded: string): (at: number) => number {
  if (plain.length === folded.length) return at => at;
  const starts: number[] = [];
  let from = 0;
  for (const letter of plain) {
    for (let count = foldText(letter).length; count > 0; count--) starts.push(from);
    from += letter.length;
  }
  return at => starts[at] ?? plain.length;
}

// Starts and ends at a space when one is near, and never inside a character stored as two units.
function wordStart(text: string, from: number, first: number): number {
  if (from === 0) return 0;
  const space = text.indexOf(' ', from - 1);
  return space >= 0 && space < first ? space + 1 : wholeCharacter(text, from);
}

function wordEnd(text: string, to: number): number {
  if (to === text.length) return to;
  const space = text.lastIndexOf(' ', to);
  return space > to - 15 ? space : wholeCharacter(text, to);
}

const wholeCharacter = (text: string, at: number) => /[\uDC00-\uDFFF]/.test(text[at] ?? '') ? at + 1 : at;
