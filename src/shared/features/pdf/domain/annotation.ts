// The annotation record schema, matching docs/schemas: one mark on a page of a PDF, kept apart from the PDF itself. Positions
// are in PDF points from the page's top-left corner, not in any PDF library's own format.
import * as v from 'valibot';
import { nonBlank } from '../../tasks/domain/task';
import { decodeEdits } from './drawingStrokes';
import { decodeStrokes, maxDrawingPoints, maxDrawingStrokes, maxPosition } from './strokes';

export const maximumAnnotationText = 10_000;

export const annotationKinds = ['highlight', 'underline', 'strikethrough', 'pen', 'highlighter', 'comment', 'textBox'] as const;
export type AnnotationKind = typeof annotationKinds[number];

const between = (min: number, max: number) => v.pipe(v.number(), v.finite('Invalid number'), v.minValue(min, 'Invalid number'), v.maxValue(max, 'Invalid number'));
const position = between(-maxPosition, maxPosition);
const size = between(0.01, maxPosition);

/** Marked text, as each line's four corners: top left, top right, bottom right, bottom left, as x then y. */
const markedText = v.strictObject({ quads: v.pipe(v.array(v.strictTuple([position, position, position, position, position, position, position, position])),
  v.minLength(1), v.maxLength(500)) });
const pin = v.strictObject({ point: v.strictTuple([position, position]) });
const box = v.strictObject({ box: v.strictObject({ x: position, y: position, width: size, height: size }) });
const geometries = { highlight: markedText, underline: markedText, strikethrough: markedText, pen: v.null(), highlighter: v.null(), comment: pin, textBox: box };

/** The editable fields. geometry is one value, written whole, so two devices moving an annotation settle on one position. */
export const annotationFieldsSchema = v.strictObject({
  /** Null for a drawing, whose place is in its strokes. */
  geometry: v.nullable(v.union([markedText, pin, box], 'Invalid position')),
  /** For a drawing, the colour it was drawn in, and its width below. */
  color: v.pipe(v.string(), v.regex(/^#[0-9a-f]{6}$/, 'Invalid colour')),
  opacity: between(0, 1),
  /** Line width of a drawing; otherwise null. */
  width: v.nullable(between(0.1, 100)),
  /** The strokes of a drawing that were moved, restyled or erased since it was drawn; otherwise null. */
  strokeEdits: v.nullable(v.string()),
  /** The plain text of a comment or text box; otherwise empty. */
  text: v.pipe(v.string(), v.maxLength(maximumAnnotationText, 'Text can be up to 10,000 characters.')),
  /** For a text box; otherwise null. */
  fontSize: v.nullable(between(1, 500)),
});
const fixedFields = {
  attachmentId: nonBlank('Invalid file ID'),
  page: v.pipe(v.number(), v.integer(), v.minValue(0, 'Invalid page')),
  kind: v.picklist(annotationKinds, 'Invalid annotation kind'),
  createdAt: v.pipe(v.string(), v.isoTimestamp('Invalid time')),
  strokes: v.nullable(v.string()),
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

function fitsKind({ kind, geometry, strokes, strokeEdits, width, text, fontSize }: AnnotationFields & { kind: AnnotationKind; strokes: string | null }): boolean {
  const isDrawing = kind === 'pen' || kind === 'highlighter';
  if (!v.is(geometries[kind], geometry) || isDrawing !== (strokes !== null) || isDrawing !== (width !== null) || isDrawing !== (strokeEdits !== null)) return false;
  if ((kind === 'textBox') !== (fontSize !== null) || (text !== '' && kind !== 'comment' && kind !== 'textBox')) return false;
  return strokes === null || strokeEdits === null || fitsStrokes(strokes, strokeEdits);
}

function fitsStrokes(encoded: string, encodedEdits: string): boolean {
  let strokes, edits;
  try { strokes = decodeStrokes(encoded); edits = [...decodeEdits(encodedEdits)]; } catch { return false; }
  return strokes.length <= maxDrawingStrokes && strokes.reduce((points, stroke) => points + stroke.length, 0) <= maxDrawingPoints
    && edits.every(([number, look]) => number < strokes.length && (!look || look.width >= 0.1 && Math.max(Math.abs(look.dx), Math.abs(look.dy)) <= maxPosition))
    // A drawing with nothing left is deleted instead.
    && edits.filter(([, look]) => look === null).length < strokes.length;
}
