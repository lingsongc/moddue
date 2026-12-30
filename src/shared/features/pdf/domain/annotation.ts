// The annotation record schema, matching docs/schemas: one mark on a page of a PDF, kept apart from the PDF itself. Positions
// are in PDF points from the page's top-left corner, not in any PDF library's own format.
import * as v from 'valibot';
import { nonBlank } from '../../tasks/domain/task';
import { decodeStrokes, maxDrawingPoints, maxPosition } from './strokes';

export const maximumAnnotationText = 10_000;

export const annotationKinds = ['highlight', 'underline', 'strikethrough', 'pen', 'highlighter', 'comment', 'textBox'] as const;
export type AnnotationKind = typeof annotationKinds[number];

const between = (min: number, max: number) => v.pipe(v.number(), v.finite('Invalid number'), v.minValue(min, 'Invalid number'), v.maxValue(max, 'Invalid number'));
const position = between(-maxPosition, maxPosition);
const size = between(0.01, maxPosition);
const strokeNumber = v.pipe(v.number(), v.integer(), v.minValue(0));

/** Marked text, as each line's four corners: top left, top right, bottom right, bottom left, as x then y. */
const markedText = v.strictObject({ quads: v.pipe(v.array(v.strictTuple([position, position, position, position, position, position, position, position])),
  v.minLength(1), v.maxLength(500)) });
const pin = v.strictObject({ point: v.strictTuple([position, position]) });
const box = v.strictObject({ box: v.strictObject({ x: position, y: position, width: size, height: size }) });
/** How far a drawing was moved from where it was drawn, and the numbers of its erased strokes. */
const drawing = v.strictObject({ dx: position, dy: position, erased: v.pipe(v.array(strokeNumber), v.maxLength(maxDrawingPoints)) });
const geometries = { highlight: markedText, underline: markedText, strikethrough: markedText, pen: drawing, highlighter: drawing, comment: pin, textBox: box };

/** The editable fields. geometry is one value, written whole, so two devices moving an annotation settle on one position. */
export const annotationFieldsSchema = v.strictObject({
  geometry: v.union([markedText, pin, box, drawing], 'Invalid position'),
  color: v.pipe(v.string(), v.regex(/^#[0-9a-f]{6}$/, 'Invalid colour')),
  opacity: between(0, 1),
  /** Line width of a drawing; otherwise null. */
  width: v.nullable(between(0.1, 100)),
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

function fitsKind({ kind, geometry, strokes, width, text, fontSize }: AnnotationFields & { kind: AnnotationKind; strokes: string | null }): boolean {
  const isDrawing = kind === 'pen' || kind === 'highlighter';
  if (!v.is(geometries[kind], geometry) || isDrawing !== (strokes !== null) || isDrawing !== (width !== null)) return false;
  if ((kind === 'textBox') !== (fontSize !== null) || (text !== '' && kind !== 'comment' && kind !== 'textBox')) return false;
  return strokes === null || !('erased' in geometry) || fitsStrokes(strokes, geometry.erased);
}

function fitsStrokes(encoded: string, erased: readonly number[]): boolean {
  let strokes;
  try { strokes = decodeStrokes(encoded); } catch { return false; }
  return strokes.reduce((points, stroke) => points + stroke.length, 0) <= maxDrawingPoints
    // A drawing with nothing left is deleted instead.
    && erased.length < strokes.length && new Set(erased).size === erased.length && erased.every(number => number < strokes.length);
}
