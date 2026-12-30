// Annotations already in a PDF that is being added, from Moddue or another app: takes the ones that can become records out of it,
// so they can be edited like any other.
import type { Annotation, localEngine } from '@embedpdf/engine';
import { maximumAnnotationText, type AnnotationRecord } from '../domain/annotation';
import { withStroke } from '../domain/drawingStrokes';
import { maxDrawingPoints, maxDrawingStrokes, splitStroke, type Stroke } from '../domain/strokes';
import { imageInCopy, pictureLabel } from './copiedPictures';
import { annotationScope, authorOf, fromLibrary, newDrawing, noteIn, type LibraryAnnotation, type PdfPage } from './annotationMapping';

type Engine = ReturnType<typeof localEngine>;
type Ink = Extract<Annotation, { subtype: 'ink' }>;
/** Records and the marks in the PDF they stand for. */
type Taken = { records: AnnotationRecord[]; marks: readonly Annotation[]; picture?: TakenPicture };
/** A picture's image, under the ID its record names. */
export type TakenPicture = { id: string; contents: Blob };

/**
 * The PDF without the annotations that became records. Null for one with none, or that forbids annotations or can't be read, such
 * as with a password. An annotation a record can't hold stays in the PDF.
 */
export async function takeAnnotations(engine: Engine, bytes: Uint8Array, attachmentId: string):
  Promise<{ bytes: Uint8Array<ArrayBuffer>; records: AnnotationRecord[]; pictures: TakenPicture[] } | null> {
  try {
    const doc = await engine.open({ kind: 'bytes', bytes: bytes.slice() }, { scope: annotationScope, identity: { userId: crypto.randomUUID() } });
    let taken: Taken[];
    try {
      if (!doc.security.allows('doc.annotate.modify')) return null;
      const { annotations } = await doc.annotations.list();
      const answered = new Set(annotations.map(({ reply }) => reply && objectNumber(reply.to)));
      const canShow = async (text: string) => (await doc.fonts.resolve({ runs: [{ text, fontFamily: 'helvetica' }] })).missingCharacters.length === 0;
      const movable: Annotation[] = [];
      for (const mark of annotations) {
        const number = objectNumber(mark.ref);
        if (number !== null && !answered.has(number) && fitsRecord(mark) && (mark.subtype !== 'free-text' || await canShow(mark.contents ?? ''))) movable.push(mark);
      }
      if (movable.length === 0) return null;
      const { pages } = await doc.pages.list();
      const others: Taken[] = [];
      for (const mark of movable) {
        if (mark.subtype === 'ink') continue;
        const contents = mark.subtype === 'stamp' ? await imageInCopy(engine, doc, mark).catch(() => null) : null;
        const picture = contents ? { id: crypto.randomUUID(), contents } : undefined;
        const record = fromLibrary(mark as LibraryAnnotation, crypto.randomUUID(), pages, attachmentId, undefined, picture?.id);
        if (record) others.push({ records: [record], marks: [mark], picture });
      }
      taken = [...drawingsOf(movable, pages, attachmentId).filter(({ records }) => records.length > 0), ...others];
    } finally {
      await doc.close();
    }
    if (taken.length === 0) return null;
    return { bytes: await without(engine, bytes, taken.flatMap(({ marks }) => marks)), records: taken.flatMap(({ records }) => records), pictures: taken.flatMap(({ picture }) => picture ?? []) };
  } catch {
    return null;
  }
}

/** Written anew, because the file would otherwise still hold what was removed. */
async function without(engine: Engine, bytes: Uint8Array, marks: readonly Annotation[]): Promise<Uint8Array<ArrayBuffer>> {
  const numbers = new Set(marks.map(({ ref }) => objectNumber(ref)));
  const left = async (doc: Awaited<ReturnType<Engine['open']>>) => (await doc.annotations.list()).annotations.filter(({ ref }) => numbers.has(objectNumber(ref)));
  const quick = withoutObjects(bytes, marks.flatMap(({ ref, popup }) => [objectNumber(ref), popup && objectNumber(popup)]).filter(number => number !== null));
  let doc = await engine.open({ kind: 'bytes', bytes: quick ?? bytes.slice() }).catch(() => null);
  if (!doc || (await left(doc)).length > 0) {
    // A PDF whose table of contents is damaged. The library takes them out one by one, which is slow when there are many.
    await doc?.close();
    doc = await engine.open({ kind: 'bytes', bytes });
    for (const { page, ref } of await left(doc)) await doc.page(page).annotations.delete(ref);
  }
  try {
    return new Uint8Array(await doc.download({ mode: 'rewrite' }));
  } finally {
    await doc.close();
  }
}

/** Adds an update to the end of a PDF that lists objects as deleted, as PDF editors do; null when its last table can't be read. */
function withoutObjects(bytes: Uint8Array, numbers: readonly number[]): Uint8Array | null {
  const text = new TextDecoder('latin1');
  const previous = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text.decode(bytes.subarray(-2048)))?.[1];
  if (!previous) return null;
  const table = text.decode(bytes.subarray(Number(previous)));
  const [size] = /\/Size\s+\d+/.exec(table) ?? [], [root] = /\/Root\s+\d+\s+\d+\s+R/.exec(table) ?? [];
  if (!size || !root) return null;
  const rest = [/\/Encrypt\s+\d+\s+\d+\s+R/, /\/Info\s+\d+\s+\d+\s+R/, /\/ID\s*\[\s*<[^>]*>\s*<[^>]*>\s*\]/].map(entry => entry.exec(table)?.[0] ?? '').join('');
  const update = new TextEncoder().encode(`\nxref\n${numbers.map(number => `${number} 1\n0000000000 65535 f \n`).join('')}trailer\n<<${size}${root}${rest}/Prev ${previous}>>\nstartxref\n${bytes.length + 1}\n%%EOF`);
  const updated = new Uint8Array(bytes.length + update.length);
  updated.set(bytes);
  updated.set(update, bytes.length);
  return updated;
}

const objectNumber = (ref: Annotation['ref']) => ref.kind === 'objectNumber' ? ref.objectNumber : null;

/** Whether a record would keep everything the annotation shows and says. */
function fitsRecord(mark: Annotation): boolean {
  if (mark.hidden || mark.invisible || mark.noView || mark.locked || mark.lockedContents || mark.readOnly || mark.reply) return false;
  if (mark.subtype === 'stamp') return mark.name === pictureLabel && mark.opacity === 1 && mark.blendMode === 'normal';
  if (mark.subtype === 'text') return mark.state === null && !!mark.contents?.trim();
  if (mark.subtype === 'free-text') return !!mark.contents?.trim() && mark.intent !== 'free-text-callout' && mark.interiorColor === null
    && (mark.strokeWidth === 0 || mark.intent === 'free-text-typewriter');
  if (mark.subtype === 'ink') return mark.borderStyle === 'solid' && (noteIn(mark)?.length ?? 0) <= maximumAnnotationText;
  if (!('borderStyle' in mark)) return true;
  // A dashed or cloudy outline, a measurement or its caption.
  return mark.borderStyle === 'solid' && mark.blendMode === 'normal' && !('intent' in mark && /dimension|cloud/.test(mark.intent ?? ''))
    && !('cloudyIntensity' in mark && mark.cloudyIntensity) && !('captionEnabled' in mark && mark.captionEnabled) && !('leader' in mark && mark.leader);
}

/** Strokes of one page are stored together, in as many drawings as they need, which keeps the number of synced files down. */
function drawingsOf(movable: readonly Annotation[], pages: readonly PdfPage[], attachmentId: string): Taken[] {
  const groups = new Map<string, Ink[]>();
  for (const mark of movable) {
    if (mark.subtype !== 'ink') continue;
    const key = [mark.page.objectNumber, inkKind(mark), mark.opacity, authorOf(mark)].join();
    const group = groups.get(key);
    if (group) group.push(mark); else groups.set(key, [mark]);
  }
  return [...groups.values()].flatMap(marks => {
    const drawings: { mark: Ink; strokes: Stroke[] }[][] = [];
    let points = Infinity, count = 0;
    for (const mark of marks) {
      const strokes = joined(mark.inkList).flatMap(stroke => splitStroke(stroke, maxDrawingPoints));
      const more = strokes.reduce((sum, stroke) => sum + stroke.length, 0);
      if (points + more > maxDrawingPoints || count + strokes.length > maxDrawingStrokes) { drawings.push([]); points = 0; count = 0; }
      drawings[drawings.length - 1].push({ mark, strokes });
      points += more;
      count += strokes.length;
    }
    return drawings.map((drawn): Taken => {
      const strokes = drawn.flatMap(({ mark, strokes: own }) => own.map((stroke, part) => ({ stroke, ...lookOf(mark), ...part === 0 && { note: noteIn(mark) ?? undefined } })));
      const [{ mark: first }] = drawn;
      const drawing = newDrawing(first as LibraryAnnotation, crypto.randomUUID(),
        { style: { kind: inkKind(first), ...lookOf(first) }, strokes: strokes.map(({ stroke }) => stroke) }, pages, attachmentId);
      const record = drawing && strokes.reduce((styled, { colour, width, note }, number) => withStroke(styled, number, { dx: 0, dy: 0, color: colour, width, note }), drawing);
      return { records: record ? [record] : [], marks: drawn.map(({ mark }) => mark) };
    });
  });
}

const inkKind = ({ intent, blendMode }: Ink) => intent === 'ink-highlight' || blendMode === 'multiply' ? 'highlighter' : 'pen';
const lookOf = ({ color, strokeWidth }: Ink) => ({ colour: String(color).toLowerCase(), width: Math.round(strokeWidth * 100) / 100 });

/** A copy made by Moddue has pen strokes in short pieces, each starting where the last one ended. */
function joined(pieces: Ink['inkList']): Stroke[] {
  const strokes: [number, number][][] = [];
  for (const piece of pieces) {
    const points = piece.map(({ x, y }): [number, number] => [x, y]);
    const last = strokes.at(-1)?.at(-1);
    if (last && points.length > 1 && Math.hypot(points[0][0] - last[0], points[0][1] - last[1]) < 0.02) strokes[strokes.length - 1].push(...points.slice(1));
    else strokes.push(points);
  }
  return strokes.filter(stroke => stroke.length > 0);
}
