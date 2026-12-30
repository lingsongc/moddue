// Turns annotation records into the PDF library's form and back, and says what the library may do with a PDF's annotations.
import type { Annotation, PageRef, SyncRecord } from '@embedpdf/engine';
import * as v from 'valibot';
import { annotationRecordSchema, maximumAnnotationText, type AnnotationFields, type AnnotationKind, type AnnotationRecord, maximumAuthor } from '../domain/annotation';
import { strokeLook, strokeName, type StrokeLook } from '../domain/drawingStrokes';
import { decodeStrokes, encodeStrokes, type Stroke } from '../domain/strokes';
import type { DrawingStyle } from '../strokeGroups';

export type LibraryAnnotation = NonNullable<SyncRecord['data']>;
/** A page of the open PDF, and how far it is turned for reading, in degrees clockwise. */
export type PdfPage = { ref: PageRef; rotation: number };

/** What the PDF itself allows, with changes only to the annotations made here, never to those already in the file. */
export const annotationScope = ['pdf.permissions', 'doc.download', 'doc.annotate.import',
  'annotations:create:self', 'annotations:update:self', 'annotations:delete:self'] as const;

export const subtypes = { highlight: 'highlight', underline: 'underline', strikethrough: 'strikeout', pen: 'ink', highlighter: 'ink', comment: 'text',
  textBox: 'free-text', rectangle: 'square', ellipse: 'circle', line: 'line', arrow: 'line', polygon: 'polygon', polyline: 'polyline', picture: 'stamp' } as const satisfies Record<AnnotationKind, Annotation['subtype']>;
export const noteSize = 20;
type LineEnd = Extract<AnnotationFields['geometry'], { points: unknown }>['ends'][number];

const round = (value: number) => Math.round(value * 100) / 100;
/** A text box or picture is upright on a turned page, so its own turn undoes the page's. A page's turn never changes, so it isn't stored. */
export const turnOn = (page: Pick<PdfPage, 'rotation'>) => (360 - page.rotation % 360) % 360;
/** The library keeps less exact numbers, so one that only differs in that counts as the one it was given. */
const keep = (value: number, previous: number | null | undefined) => previous != null && round(previous) === round(value) ? previous : round(value);

/** The marks a record is on the page: one for each stroke of a drawing that isn't erased, and otherwise one with the record's ID as its name. */
export function toLibrary(record: AnnotationRecord, page: PdfPage, userId: string): { name: string; data: LibraryAnnotation }[] {
  const mark = (name: string, fields: object) => ({ name, data: { page: page.ref, nm: name, reply: null, userId, createdAt: record.createdAt, opacity: record.opacity,
    ...record.author && { author: record.author }, subtype: subtypes[record.kind], ...fields } as unknown as LibraryAnnotation });
  if (record.strokes === null) return [mark(record.id, libraryFields(record, turnOn(page)))];
  const kind = record.kind === 'highlighter' ? record.kind : 'pen';
  return decodeStrokes(record.strokes).flatMap((stroke, number) => {
    const look = strokeLook(record, number);
    return look ? [mark(strokeName(record.id, number), { ...inkFields({ kind, colour: look.color, width: look.width }, stroke, look), ...look.note && { contents: look.note } })] : [];
  });
}

function libraryFields({ geometry, color, fill, width, text, fontSize, kind }: AnnotationRecord, turn: number) {
  if (!geometry) throw new Error('A drawing is shown by its strokes');
  const note = text ? { contents: text } : {};
  if ('quads' in geometry) return { color, ...note, ...kind === 'highlight' && { blendMode: 'multiply' }, quadPoints: geometry.quads.map(([ax, ay, bx, by, cx, cy, dx, dy]) => ({
    upperLeft: { x: ax, y: ay }, upperRight: { x: bx, y: by }, lowerRight: { x: cx, y: cy }, lowerLeft: { x: dx, y: dy } })) };
  if ('point' in geometry) return { color, contents: text, icon: 'comment', noZoom: true, noRotate: true,
    rect: { x: geometry.point[0], y: geometry.point[1], width: noteSize, height: noteSize } };
  // Its image goes beside this.
  if (kind === 'picture') return { ...note, fit: 'contain', box: (geometry as { box: object }).box, ...turn && { rotation: turn } };
  const shape = { color, ...note, strokeWidth: width, ...fill && { interiorColor: fill } };
  if ('points' in geometry) {
    const points = geometry.points.map(([x, y]) => ({ x, y })), [start, end] = geometry.ends;
    if (kind === 'line' || kind === 'arrow') return { ...shape, linePoints: { start: points[0], end: points[1] }, lineEndings: { start, end } };
    return { ...shape, vertices: points, ...kind === 'polyline' && { lineEndings: { start, end } } };
  }
  if (kind !== 'textBox') return { ...shape, box: geometry.box };
  return { color, fontColor: color, fontFamily: 'helvetica', fontSize, strokeWidth: 0, contents: text, box: geometry.box, ...turn && { rotation: turn } };
}

/** One stroke as the library holds it, moved by dx and dy. */
export function inkFields({ kind, colour, width }: DrawingStyle, stroke: Stroke, { dx, dy } = { dx: 0, dy: 0 }) {
  return { subtype: 'ink' as const, color: colour, strokeWidth: width, ...kind === 'highlighter' && { blendMode: 'multiply' as const, intent: 'ink-highlight' as const },
    inkList: [stroke.map(([x, y]) => ({ x: x + dx, y: y + dy }))] };
}

type Box = { x: number; y: number; width: number; height: number };
/** The library draws a shape's line inside its box, so a line along this one needs a box half the line further out. */
export const boxAround = (box: Box, line: number): Box => ({ x: box.x - line / 2, y: box.y - line / 2, width: box.width + line, height: box.height + line });
/** A rectangle or ellipse in a pen's colour and width, with its line along the box. */
export const shapeFields = (kind: 'rectangle' | 'ellipse', { colour, width }: DrawingStyle, box: Box) => {
  const look = { color: colour, strokeWidth: width, box: boxAround(box, width) };
  return kind === 'rectangle' ? { subtype: 'square' as const, ...look } : { subtype: 'circle' as const, ...look };
};

/** The record of a drawing just made, from its first stroke on the page; null when a record can't hold it. */
export function newDrawing(data: LibraryAnnotation, id: string, { style, strokes }: { style: DrawingStyle; strokes: readonly Stroke[] }, pages: readonly PdfPage[], attachmentId: string): AnnotationRecord | null {
  try {
    const checked = v.safeParse(annotationRecordSchema, { schemaVersion: 1, id, appDataId: unsaved, attachmentId, page: pageOf(data, pages), kind: style.kind,
      createdAt: data.createdAt ?? new Date().toISOString(), strokes: encodeStrokes(strokes), geometry: null, strokeEdits: '', strokeNotes: [], fill: null, author: authorOf(data), imageId: null,
      color: style.colour, opacity: 'opacity' in data && typeof data.opacity === 'number' ? round(data.opacity) : 1, width: style.width, text: '', fontSize: null });
    return checked.success ? checked.output : null;
  } catch { return null; }
}

/** How a stroke of a drawing looks now; null when a record can't hold it, such as a stretched one. */
export function strokeFromLibrary(data: LibraryAnnotation, record: AnnotationRecord, number: number, pages: readonly PdfPage[]): StrokeLook | null {
  if (data.subtype !== 'ink' || data.rotation || data.inkList.length !== 1 || pageOf(data, pages) !== record.page) return null;
  const [drawn] = data.inkList, stroke = decodeStrokes(record.strokes ?? '')[number];
  if (!stroke || drawn.length !== stroke.length) return null;
  const before = strokeLook(record, number);
  const dx = keep(drawn[0].x - stroke[0][0], before?.dx ?? 0), dy = keep(drawn[0].y - stroke[0][1], before?.dy ?? 0);
  const isSameShape = stroke.every(([x, y], point) => Math.abs(drawn[point].x - x - dx) < 0.03 && Math.abs(drawn[point].y - y - dy) < 0.03);
  const note = noteIn(data);
  if (!isSameShape || note && note.length > maximumAnnotationText) return null;
  return { dx, dy, color: String(data.color).toLowerCase(), width: keep(data.strokeWidth, before?.width ?? record.width), ...note && { note } };
}

const pageOf = (data: LibraryAnnotation, pages: readonly PdfPage[]) => pages.findIndex(({ ref }) => ref.objectNumber === data.page.objectNumber);
/** Filled in when the record is saved. */
const unsaved = 'unsaved';

/** The record for what the library now holds, except for a drawing; null when a record can't hold it, such as one of another kind. A new
 *  picture needs the ID of its image, so one from another app has no record. */
export function fromLibrary(data: LibraryAnnotation, id: string, pages: readonly PdfPage[], attachmentId: string, previous: AnnotationRecord | undefined, imageId: string | null = null): AnnotationRecord | null {
  const page = pageOf(data, pages);
  if (page < 0) return null;
  const kind = previous?.kind ?? kindOf(data);
  if (!kind || subtypes[kind] !== data.subtype) return null;
  const fields = fieldsOf(data, previous, turnOn(pages[page]));
  if (!fields) return null;
  const record = { schemaVersion: 1, id, attachmentId, page, kind,
    appDataId: previous?.appDataId ?? unsaved,
    createdAt: previous?.createdAt ?? data.createdAt ?? new Date().toISOString(), strokes: null, author: previous ? previous.author : authorOf(data), imageId: previous ? previous.imageId : imageId, ...fields };
  const checked = v.safeParse(annotationRecordSchema, record);
  return checked.success ? checked.output : null;
}

export function kindOf(data: Annotation | LibraryAnnotation): AnnotationKind | null {
  if (data.subtype === 'ink') return data.intent === 'ink-highlight' ? 'highlighter' : 'pen';
  if (data.subtype === 'line') return data.lineEndings && (data.lineEndings.start !== 'none' || data.lineEndings.end !== 'none') ? 'arrow' : 'line';
  return (Object.keys(subtypes) as AnnotationKind[]).find(kind => subtypes[kind] === data.subtype) ?? null;
}

function fieldsOf(data: LibraryAnnotation, previous: AnnotationRecord | undefined, turn: number): AnnotationFields | null {
  const before = previous?.geometry;
  const opacity = 'opacity' in data && typeof data.opacity === 'number' ? keep(data.opacity, previous?.opacity) : 1;
  const text = (data.contents ?? '').replace(/\r\n?/g, '\n');
  const shared = { color: 'color' in data ? String(data.color).toLowerCase() : '', opacity, fill: null, width: null, strokeEdits: null, strokeNotes: null, text: noteIn(data) ?? '', fontSize: null };
  const boxed = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }) => {
    const old = before && 'box' in before ? before.box : null;
    return { box: { x: keep(x, old?.x), y: keep(y, old?.y), width: keep(width, old?.width), height: keep(height, old?.height) } };
  };
  const shape = (outline: AnnotationFields['geometry']): AnnotationFields | null => 'strokeWidth' in data && !('rotation' in data && data.rotation) ? { ...shared, geometry: outline,
    width: keep(data.strokeWidth ?? 0, previous?.width), fill: 'interiorColor' in data && data.interiorColor ? String(data.interiorColor).toLowerCase() : null } : null;
  const path = (points: readonly { x: number; y: number }[], ends: { start: LineEnd; end: LineEnd } | null | undefined) => {
    const old = before && 'points' in before ? before.points : [];
    return shape({ points: points.map(({ x, y }, corner): [number, number] => [keep(x, old[corner]?.[0]), keep(y, old[corner]?.[1])]), ends: [ends?.start ?? 'none', ends?.end ?? 'none'] });
  };
  switch (data.subtype) {
    case 'highlight': case 'underline': case 'strikeout': {
      const old = before && 'quads' in before ? before.quads : [];
      const quads = data.quadPoints.map(({ upperLeft: a, upperRight: b, lowerRight: c, lowerLeft: d }, line) =>
        [a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y].map((value, corner) => keep(value, old[line]?.[corner])) as [number, number, number, number, number, number, number, number]);
      return { ...shared, geometry: { quads } };
    }
    case 'text': {
      const old = before && 'point' in before ? before.point : null;
      return { ...shared, text, geometry: { point: [keep(data.rect.x, old?.[0]), keep(data.rect.y, old?.[1])] } };
    }
    case 'free-text': {
      if (((data.rotation ?? 0) + 360) % 360 !== turn) return null;
      return { ...shared, color: (data.fontColor ?? shared.color).toLowerCase(), text, fontSize: keep(data.fontSize, previous?.fontSize),
        geometry: boxed(data.box ?? data.rect) };
    }
    case 'stamp': return ((data.rotation ?? 0) + 360) % 360 === turn ? { ...shared, color: '#000000', geometry: boxed(data.box ?? data.rect) } : null;
    case 'square': case 'circle': return shape(boxed(data.box ?? data.rect));
    case 'line': return path([data.linePoints.start, data.linePoints.end], data.lineEndings);
    case 'polygon': return path(data.vertices, null);
    case 'polyline': return path(data.vertices, data.lineEndings);
    default: return null;
  }
}

/** An annotation's place in the file as text, which one from another app has even without a name. */
export const refKey = (ref: Annotation['ref']) => JSON.stringify(ref);

/** Who made an annotation that came with a PDF; null when it doesn't say. */
export const authorOf = (data: { author?: string | null }) => data.author?.trim().slice(0, maximumAuthor) || null;

/** The text behind an annotation that only shows once it is opened; null when there is none, or the page or a control already uses it. */
export function noteIn({ subtype, contents }: { subtype: Annotation['subtype']; contents?: string | null }): string | null {
  if (subtype === 'free-text' || subtype === 'link' || subtype === 'widget' || !contents?.trim()) return null;
  return contents.replace(/\r\n?/g, '\n');
}

/** A box made taller, with the corner its text starts from kept in place; a turned box turns around its middle. */
export function growBox(box: { x: number; y: number; width: number; height: number }, height: number, rotation: number) {
  const angle = rotation * Math.PI / 180, half = (height - box.height) / 2;
  return { x: box.x - half * Math.sin(angle), y: box.y + half * Math.cos(angle) - half, width: box.width, height };
}
