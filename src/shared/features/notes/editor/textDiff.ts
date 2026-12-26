// Finds what changed between two lists or texts, and combines two people's changes to one text word by word.
export type ListChange = { start: number; end: number; insert: { start: number; end: number } };
export type TextChange = { start: number; end: number; text: string };

// A longer stretch is replaced as a whole, because comparing takes time and memory for every pair.
const maxComparisons = 4_000_000;

/** The changes that turn before into after, in order: before's start to end is replaced by after's insert range. */
export function diff(before: readonly string[], after: readonly string[]): ListChange[] {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let tail = 0;
  while (tail < before.length - start && tail < after.length - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const rows = before.length - tail - start, columns = after.length - tail - start;
  if (!rows && !columns) return [];
  if (!rows || !columns || rows * columns > maxComparisons) {
    return [{ start, end: start + rows, insert: { start, end: start + columns } }];
  }

  // The longest common part from each pair of positions to the end.
  const width = columns + 1;
  const common = new Uint32Array((rows + 1) * width);
  for (let row = rows - 1; row >= 0; row--) {
    for (let column = columns - 1; column >= 0; column--) {
      common[row * width + column] = before[start + row] === after[start + column] ? common[(row + 1) * width + column + 1] + 1
        : Math.max(common[(row + 1) * width + column], common[row * width + column + 1]);
    }
  }
  const changes: ListChange[] = [];
  for (let row = 0, column = 0; row < rows || column < columns;) {
    const [fromRow, fromColumn] = [row, column];
    while ((row < rows || column < columns) && !(row < rows && column < columns && before[start + row] === after[start + column])) {
      if (column === columns || (row < rows && common[(row + 1) * width + column] >= common[row * width + column + 1])) row++;
      else column++;
    }
    if (row > fromRow || column > fromColumn) {
      changes.push({ start: start + fromRow, end: start + row, insert: { start: start + fromColumn, end: start + column } });
    }
    while (row < rows && column < columns && before[start + row] === after[start + column]) { row++; column++; }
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
