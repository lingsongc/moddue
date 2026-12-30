// The annotation record schema, matching docs/schemas: one mark on a page of a PDF, kept apart from the PDF itself. Positions
// are in PDF points from the page's top-left corner, not in any PDF library's own format.
import * as v from 'valibot';
import { nonBlank } from '../../tasks/domain/task';
import { decodeEdits } from './drawingStrokes';
import { decodeStrokes, maxDrawingPoints, maxDrawingStrokes, maxPosition } from './strokes';

export const maximumAnnotationText = 10_000;
export const maximumAuthor = 200;

export const annotationKinds = ['highlight', 'underline', 'strikethrough', 'pen', 'highlighter', 'comment', 'textBox',
  'rectangle', 'ellipse', 'line', 'arrow', 'polygon', 'polyline', 'picture'] as const;
export type AnnotationKind = typeof annotationKinds[number];
export const shapeKinds = ['rectangle', 'ellipse', 'line', 'arrow', 'polygon', 'polyline'] as const satisfies readonly AnnotationKind[];

const lineEnds = ['none', 'square', 'circle', 'diamond', 'open-arrow', 'closed-arrow', 'butt', 'r-open-arrow', 'r-closed-arrow', 'slash'] as const;

const between = (min: number, max: number) => v.pipe(v.number(), v.finite('Invalid number'), v.minValue(min, 'Invalid number'), v.maxValue(max, 'Invalid number'));
const position = between(-maxPosition, maxPosition);
const size = between(0.01, maxPosition);

/** Marked text, as each line's four corners: top left, top right, bottom right, bottom left, as x then y. */
const markedText = v.strictObject({ quads: v.pipe(v.array(v.strictTuple([position, position, position, position, position, position, position, position])),
  v.minLength(1), v.maxLength(500)) });
const pin = v.strictObject({ point: v.strictTuple([position, position]) });
const box = v.strictObject({ box: v.strictObject({ x: position, y: position, width: size, height: size }) });
const point = v.strictTuple([position, position]);
/** The corners in order, and what is drawn at the first and last. */
const path = v.strictObject({ points: v.pipe(v.array(point), v.minLength(2), v.maxLength(500)), ends: v.strictTuple([v.picklist(lineEnds), v.picklist(lineEnds)]) });
const geometries = { highlight: markedText, underline: markedText, strikethrough: markedText, pen: v.null(), highlighter: v.null(), comment: pin, textBox: box,
  rectangle: box, ellipse: box, line: path, arrow: path, polygon: path, polyline: path, picture: box };
const noteText = v.pipe(v.string(), v.maxLength(maximumAnnotationText, 'Text can be up to 10,000 characters.'));
const colour = v.pipe(v.string(), v.regex(/^#[0-9a-f]{6}$/, 'Invalid colour'));

/** The editable fields. geometry is one value, written whole, so two devices moving an annotation settle on one position. */
export const annotationFieldsSchema = v.strictObject({
  /** Null for a drawing, whose place is in its strokes. */
  geometry: v.nullable(v.union([markedText, pin, box, path], 'Invalid position')),
  /** For a drawing, the colour it was drawn in, and its width below. A picture has no use for it. */
  color: colour,
  /** What a shape is filled with, if anything. */
  fill: v.nullable(colour),
  opacity: between(0, 1),
  /** Line width of a drawing or shape; otherwise null. */
  width: v.nullable(between(0.1, 100)),
  /** The strokes of a drawing that were moved, restyled or erased since it was drawn; otherwise null. */
  strokeEdits: v.nullable(v.string()),
  /** The notes on a drawing's strokes, by stroke number; null for the other kinds, whose note is their text. */
  strokeNotes: v.nullable(v.pipe(v.array(v.strictObject({ stroke: v.pipe(v.number(), v.integer(), v.minValue(0)), text: v.pipe(noteText, v.nonEmpty()) })),
    v.maxLength(maxDrawingStrokes))),
  /** The plain text of a comment or text box, or the note on another mark; empty for a drawing. */
  text: noteText,
  /** For a text box; otherwise null. */
  fontSize: v.nullable(between(1, 500)),
});
const fixedFields = {
  attachmentId: nonBlank('Invalid file ID'),
  page: v.pipe(v.number(), v.integer(), v.minValue(0, 'Invalid page')),
  kind: v.picklist(annotationKinds, 'Invalid annotation kind'),
  createdAt: v.pipe(v.string(), v.isoTimestamp('Invalid time')),
  strokes: v.nullable(v.string()),
  /** Who made it, where the PDF it came with says so; null for one made in Moddue. */
  author: v.nullable(v.pipe(v.string(), v.nonEmpty(), v.maxLength(maximumAuthor))),
  /** For a picture, the file its image is stored as; otherwise null. */
  imageId: v.nullable(nonBlank('Invalid file ID')),
};
export const annotationFixedFields = Object.keys(fixedFields);

export const annotationRecordSchema = v.pipe(v.strictObject({
  schemaVersion: v.literal(1, 'Unsupported record version'),
  id: nonBlank('Invalid record ID'),
  appDataId: nonBlank('Invalid dataset ID'),
  ...fixedFields,
  ...annotationFieldsSchema.entries,
}, 'Invalid annotation'), v.check(record => fitsKind(record), 'Invalid annotation'));

export type AnnotationRecord = v.InferOutput<typeof annotationRecordSchema>;
export type AnnotationFields = v.InferOutput<typeof annotationFieldsSchema>;

function fitsKind({ kind, geometry, imageId, strokes, strokeEdits, strokeNotes, width, fill, text, fontSize }: AnnotationFields & { kind: AnnotationKind; strokes: string | null; imageId: string | null }): boolean {
  const isDrawing = kind === 'pen' || kind === 'highlighter';
  const isShape = (shapeKinds as readonly AnnotationKind[]).includes(kind);
  if (!v.is(geometries[kind], geometry) || [strokes, strokeEdits, strokeNotes].some(value => isDrawing !== (value !== null)) || (isDrawing || isShape) !== (width !== null)) return false;
  if ((kind === 'picture') !== (imageId !== null)) return false;
  if ((kind === 'textBox') !== (fontSize !== null) || fill !== null && !isShape || isDrawing && text !== '') return false;
  if (geometry && 'points' in geometry && !fitsPath(kind, geometry)) return false;
  if (strokeNotes && new Set(strokeNotes.map(({ stroke }) => stroke)).size !== strokeNotes.length) return false;
  return strokes === null || strokeEdits === null || fitsStrokes(strokes, strokeEdits);
}

/** An arrow is a line with something at an end, and a polygon has no ends. */
function fitsPath(kind: AnnotationKind, { points, ends }: v.InferOutput<typeof path>): boolean {
  const hasEnds = ends.some(end => end !== 'none');
  if (kind === 'line' || kind === 'arrow') return points.length === 2 && hasEnds === (kind === 'arrow');
  return kind === 'polyline' || points.length > 2 && !hasEnds;
}

function fitsStrokes(encoded: string, encodedEdits: string): boolean {
  let strokes, edits;
  try { strokes = decodeStrokes(encoded); edits = [...decodeEdits(encodedEdits)]; } catch { return false; }
  return strokes.length <= maxDrawingStrokes && strokes.reduce((points, stroke) => points + stroke.length, 0) <= maxDrawingPoints
    && edits.every(([number, look]) => number < strokes.length && (!look || look.width >= 0.1 && Math.max(Math.abs(look.dx), Math.abs(look.dy)) <= maxPosition))
    // A drawing with nothing left is deleted instead.
    && edits.filter(([, look]) => look === null).length < strokes.length;
}
