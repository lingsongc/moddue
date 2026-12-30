// Turns annotation records into the PDF library's form and back, and says what the library may do with a PDF's annotations.
import type { Annotation, PageRef, SyncRecord } from '@embedpdf/engine';
import * as v from 'valibot';
import { annotationRecordSchema, type AnnotationFields, type AnnotationKind, type AnnotationRecord } from '../domain/annotation';
import { decodeStrokes, encodeStrokes, type Stroke } from '../domain/strokes';
import type { DrawingStyle } from '../strokeGroups';

export type LibraryAnnotation = NonNullable<SyncRecord['data']>;
type Point = { x: number; y: number };
/** A page of the open PDF, and how far it is turned for reading, in degrees clockwise. */
export type PdfPage = { ref: PageRef; rotation: number };

/** What the PDF itself allows, with changes only to the annotations made here, never to those already in the file. */
export const annotationScope = ['pdf.permissions', 'doc.download', 'doc.annotate.import',
  'annotations:create:self', 'annotations:update:self', 'annotations:delete:self'] as const;

export const subtypes = { highlight: 'highlight', underline: 'underline', strikethrough: 'strikeout', pen: 'ink', highlighter: 'ink', comment: 'text',
  textBox: 'free-text' } as const satisfies Record<AnnotationKind, Annotation['subtype']>;
const noteSize = 20;

const round = (value: number) => Math.round(value * 100) / 100;
/** A text box reads upright on a turned page, so its own turn undoes the page's. A page's turn never changes, so it isn't stored. */
const turnOn = (page: PdfPage) => (360 - page.rotation % 360) % 360;
/** The library keeps less exact numbers, so one that only differs in that counts as the one it was given. */
const keep = (value: number, previous: number | null | undefined) => previous != null && round(previous) === round(value) ? previous : round(value);

export function toLibrary(record: AnnotationRecord, page: PdfPage, userId: string): LibraryAnnotation {
  return { page: page.ref, nm: record.id, reply: null, userId, createdAt: record.createdAt, opacity: record.opacity, subtype: subtypes[record.kind],
    ...libraryFields(record, turnOn(page)) } as unknown as LibraryAnnotation;
}

function libraryFields(record: AnnotationRecord, turn: number) {
  const { geometry, color, text, width, fontSize, kind } = record;
  if ('quads' in geometry) return { color, ...kind === 'highlight' && { blendMode: 'multiply' }, quadPoints: geometry.quads.map(([ax, ay, bx, by, cx, cy, dx, dy]) => ({
    upperLeft: { x: ax, y: ay }, upperRight: { x: bx, y: by }, lowerRight: { x: cx, y: cy }, lowerLeft: { x: dx, y: dy } })) };
  if ('point' in geometry) return { color, contents: text, icon: 'comment', noZoom: true, noRotate: true,
    rect: { x: geometry.point[0], y: geometry.point[1], width: noteSize, height: noteSize } };
  if ('box' in geometry) return { color, fontColor: color, fontFamily: 'helvetica', fontSize, strokeWidth: 0, contents: text, box: geometry.box, ...turn && { rotation: turn } };
  const strokes = decodeStrokes(record.strokes ?? '').filter((_, number) => !geometry.erased.includes(number));
  return inkFields({ kind: kind === 'highlighter' ? kind : 'pen', colour: color, width: width ?? 1 }, strokes, geometry);
}

/** A drawing as the library holds it, moved by dx and dy. */
export function inkFields({ kind, colour, width }: DrawingStyle, strokes: readonly Stroke[], { dx, dy } = { dx: 0, dy: 0 }) {
  return { subtype: 'ink' as const, color: colour, strokeWidth: width, ...kind === 'highlighter' && { blendMode: 'multiply' as const, intent: 'ink-highlight' as const },
    inkList: strokes.map(stroke => stroke.map(([x, y]) => ({ x: x + dx, y: y + dy }))) };
}

/** The record for what the library now holds; null when a record can't hold it, such as a stretched drawing or another kind. */
export function fromLibrary(data: LibraryAnnotation, id: string, pages: readonly PdfPage[], attachmentId: string, previous: AnnotationRecord | undefined): AnnotationRecord | null {
  const page = pages.findIndex(({ ref }) => ref.objectNumber === data.page.objectNumber);
  if (page < 0) return null;
  const kind = previous?.kind ?? kindOf(data);
  if (!kind || subtypes[kind] !== data.subtype) return null;
  const fields = fieldsOf(data, previous, turnOn(pages[page]));
  if (!fields) return null;
  const record = { schemaVersion: 1, id, attachmentId, page, kind,
    // Filled in when the record is saved.
    appDataId: previous?.appDataId ?? 'unsaved',
    createdAt: previous?.createdAt ?? data.createdAt ?? new Date().toISOString(), strokes: previous?.strokes ?? null, ...fields };
  const checked = v.safeParse(annotationRecordSchema, record);
  return checked.success ? checked.output : null;
}

export function kindOf(data: Annotation | LibraryAnnotation): AnnotationKind | null {
  if (data.subtype === 'ink') return data.intent === 'ink-highlight' ? 'highlighter' : 'pen';
  return (Object.keys(subtypes) as AnnotationKind[]).find(kind => subtypes[kind] === data.subtype) ?? null;
}

function fieldsOf(data: LibraryAnnotation, previous: AnnotationRecord | undefined, turn: number): (AnnotationFields & { strokes?: string }) | null {
  const before = previous?.geometry;
  const opacity = 'opacity' in data && typeof data.opacity === 'number' ? keep(data.opacity, previous?.opacity) : 1;
  const text = (data.contents ?? '').replace(/\r\n?/g, '\n');
  const shared = { color: 'color' in data ? String(data.color).toLowerCase() : '', opacity, width: null, text: '', fontSize: null };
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
      const old = before && 'box' in before ? before.box : null;
      const { x, y, width, height } = data.box ?? data.rect;
      return { ...shared, color: (data.fontColor ?? shared.color).toLowerCase(), text, fontSize: keep(data.fontSize, previous?.fontSize),
        geometry: { box: { x: keep(x, old?.x), y: keep(y, old?.y), width: keep(width, old?.width), height: keep(height, old?.height) } } };
    }
    case 'ink': {
      if (data.rotation) return null;
      const width = keep(data.strokeWidth, previous?.width);
      if (previous?.strokes && before && 'erased' in before) {
        const geometry = placeOfDrawing(data.inkList, decodeStrokes(previous.strokes), before);
        return geometry && { ...shared, width, geometry };
      }
      try {
        return { ...shared, width, strokes: encodeStrokes(data.inkList.map(stroke => stroke.map(({ x, y }) => [x, y] as const))), geometry: { dx: 0, dy: 0, erased: [] } };
      } catch { return null; }
    }
    default: return null;
  }
}

/** How far the drawing as first made was moved, and which of its strokes are missing; null when its strokes were changed. */
function placeOfDrawing(drawn: readonly (readonly Point[])[], strokes: readonly Stroke[], before: { dx: number; dy: number }) {
  const [first] = drawn;
  if (!first?.length) return null;
  // Two strokes can look the same, so the one that means the drawing moved least is tried first.
  const offsets = strokes.filter(stroke => stroke.length === first.length)
    .map(([[x, y]]) => ({ dx: keep(first[0].x - x, before.dx), dy: keep(first[0].y - y, before.dy) }))
    .sort((a, b) => Math.hypot(a.dx - before.dx, a.dy - before.dy) - Math.hypot(b.dx - before.dx, b.dy - before.dy));
  for (const { dx, dy } of offsets) {
    const erased: number[] = [];
    let next = 0;
    strokes.forEach((stroke, number) => {
      const candidate = drawn[next];
      const isSame = candidate?.length === stroke.length
        && stroke.every(([x, y], point) => Math.abs(candidate[point].x - x - dx) < 0.03 && Math.abs(candidate[point].y - y - dy) < 0.03);
      if (isSame) next += 1; else erased.push(number);
    });
    if (next === drawn.length) return { dx, dy, erased };
  }
  return null;
}

/** A box made taller, with the corner its text starts from kept in place; a turned box turns around its middle. */
export function growBox(box: { x: number; y: number; width: number; height: number }, height: number, rotation: number) {
  const angle = rotation * Math.PI / 180, half = (height - box.height) / 2;
  return { x: box.x - half * Math.sin(angle), y: box.y + half * Math.cos(angle) - half, width: box.width, height };
}
