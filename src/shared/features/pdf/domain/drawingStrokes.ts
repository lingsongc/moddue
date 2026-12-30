// The strokes of a stored drawing. They are stored together, which keeps the number of synced files down, but on the page each is
// a mark of its own: it can be moved, restyled and erased without the others.
import type { AnnotationRecord } from './annotation';

/** How a stroke is now: how far it was moved from where it was drawn, its colour and width, and the note on it, if any. */
export type StrokeLook = { dx: number; dy: number; color: string; width: number; note?: string };

const separator = '/';
/** What a stroke is called on the page and in an exported PDF. */
export const strokeName = (recordId: string, stroke: number) => `${recordId}${separator}${stroke}`;
/** The record a mark on the page belongs to, and which of its strokes it is; null for a mark that is a whole record. */
export function recordOfMark(name: string): { id: string; stroke: number | null } {
  const [, id, stroke] = /^(.+)\/(\d+)$/.exec(name) ?? [];
  return id === undefined ? { id: name, stroke: null } : { id, stroke: Number(stroke) };
}

const editFormat = /^(\d{1,4})(?:,(-?\d{1,8}),(-?\d{1,8}),(#[0-9a-f]{6}),(\d{1,5}))?$/;
/**
 * The strokes that aren't as they were drawn, by number; null for an erased one. One string holds them, separated by semicolons:
 * an erased stroke is its number, and another its number, how far it was moved, its colour and its width, in whole hundredths of a point.
 */
export function decodeEdits(encoded: string): Map<number, StrokeLook | null> {
  const edits = new Map<number, StrokeLook | null>();
  for (const text of encoded ? encoded.split(';') : []) {
    const [, stroke, dx, dy, color, width] = editFormat.exec(text) ?? [];
    if (stroke === undefined || edits.has(Number(stroke))) throw new Error('Invalid stroke edits');
    edits.set(Number(stroke), color === undefined ? null : { dx: Number(dx) / 100, dy: Number(dy) / 100, color, width: Number(width) / 100 });
  }
  return edits;
}
const hundredths = (value: number) => String(Math.round(value * 100) || 0);
/** The same edits give the same text in whatever order they were made. */
export const encodeEdits = (edits: ReadonlyMap<number, StrokeLook | null>) => [...edits].sort(([a], [b]) => a - b)
  .map(([stroke, look]) => look ? [stroke, hundredths(look.dx), hundredths(look.dy), look.color, hundredths(look.width)].join() : String(stroke)).join(';');

const editsOf = ({ strokeEdits }: AnnotationRecord) => decodeEdits(strokeEdits ?? '');
export const strokeCount = ({ strokes }: AnnotationRecord) => strokes === null ? 0 : strokes.split(';').length;
export const isAllErased = (record: AnnotationRecord) => [...editsOf(record).values()].filter(look => look === null).length === strokeCount(record);
/** The drawing with nothing of it on the page. */
export const withoutStrokes = (record: AnnotationRecord): AnnotationRecord =>
  ({ ...record, strokeEdits: Array.from({ length: strokeCount(record) }, (_, stroke) => stroke).join(';') });

/** Null when the stroke is erased. */
export function strokeLook(record: AnnotationRecord, stroke: number): StrokeLook | null {
  const look = editsOf(record).get(stroke);
  if (look === null) return null;
  const note = record.strokeNotes?.find(({ stroke: noted }) => noted === stroke)?.text;
  return { ...look ?? { dx: 0, dy: 0, color: record.color, width: record.width ?? 1 }, ...note && { note } };
}

/** The drawing with one stroke changed, or erased for null. */
export function withStroke(record: AnnotationRecord, stroke: number, look: StrokeLook | null): AnnotationRecord {
  const edits = editsOf(record);
  if (look?.dx === 0 && look.dy === 0 && look.color === record.color && look.width === record.width) edits.delete(stroke); else edits.set(stroke, look);
  const others = (record.strokeNotes ?? []).filter(({ stroke: noted }) => noted !== stroke);
  const strokeNotes = look?.note ? [...others, { stroke, text: look.note }].sort((a, b) => a.stroke - b.stroke) : others;
  return { ...record, strokeEdits: encodeEdits(edits), strokeNotes };
}
