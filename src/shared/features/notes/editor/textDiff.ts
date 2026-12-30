// Finds what changed between two lists or texts, and combines two people's changes to one text word by word.
import { diffArrays } from 'diff';

export type ListChange = { start: number; end: number; insert: { start: number; end: number } };
export type TextChange = { start: number; end: number; text: string };

/** The changes that turn before into after, in order: before's start to end is replaced by after's insert range. */
export function diff(before: readonly string[], after: readonly string[]): ListChange[] {
  const changes: ListChange[] = [];
  let start = 0, column = 0;
  let current: ListChange | null = null;
  for (const { added, removed, value: { length } } of diffArrays([...before], [...after])) {
    if (!added) start += length;
    if (!removed) column += length;
    if (!added && !removed) { current = null; continue; }
    // What is removed and what is added in its place come as two parts.
    if (!current) {
      current = { start: added ? start : start - length, end: start, insert: { start: added ? column - length : column, end: column } };
      changes.push(current);
    }
    current.end = start;
    current.insert.end = column;
  }
  return changes;
}

/** The changes to make in live, which others have changed since before, so it also has the changes from before to after.
 *  Where both changed the same words, after wins. */
export function mergeWords(before: string, after: string, live: string): TextChange[] {
  const theirs = wordChanges(before, live);
  const merged: TextChange[] = [];
  for (let { start, end, text } of wordChanges(before, after)) {
    for (const other of theirs.filter(change => start < change.end && change.start < end)) {
      text = before.slice(Math.min(start, other.start), start) + text + before.slice(end, Math.max(end, other.end));
      start = Math.min(start, other.start);
      end = Math.max(end, other.end);
    }
    // Words added elsewhere right before or after the change stay on their own side of it.
    const shift = (counts: (change: TextChange) => boolean) =>
      theirs.reduce((sum, change) => counts(change) ? sum + change.text.length - (change.end - change.start) : sum, 0);
    const from = start + shift(change => change.end <= start && change.start < start || change.start === start && change.end === start);
    const to = Math.max(from, end + shift(change => change.end <= end && change.start < end || change.start === start && change.end === start));
    const last = merged.at(-1);
    // Two changes that met the same change elsewhere were widened over each other.
    if (last && from < last.end) {
      return [{ start: 0, end: live.length, text: after }];
    }
    merged.push({ start: from, end: to, text });
  }
  return merged;
}

function wordChanges(before: string, after: string): TextChange[] {
  const [from, to] = [words(before), words(after)];
  const starts = [0];
  for (const word of from) starts.push(starts.at(-1)! + word.length);
  return diff(from, to).map(({ start, end, insert }) => ({ start: starts[start], end: starts[end], text: to.slice(insert.start, insert.end).join('') }));
}

const words = (text: string) => text.match(/[\p{L}\p{N}]+|\s+|[^\p{L}\p{N}\s]/gu) ?? [];
