// A PDF's annotations as the Annotations list shows them: by page, in order down each page, each with its name.
import type { AnnotationKind, AnnotationRecord } from './domain/annotation';
import { decodeStrokes } from './domain/strokes';

export const annotationNames: Record<AnnotationKind, string> = { highlight: 'Highlight', underline: 'Underline', strikethrough: 'Strikethrough',
  pen: 'Pen drawing', highlighter: 'Highlighter drawing', comment: 'Comment', textBox: 'Text box' };

export function groupAnnotations(records: readonly AnnotationRecord[]): { page: number; annotations: AnnotationRecord[] }[] {
  const placed = records.map(record => ({ record, corner: topLeft(record) }));
  placed.sort((a, b) => a.record.page - b.record.page || a.corner[1] - b.corner[1] || a.corner[0] - b.corner[0] || (a.record.id < b.record.id ? -1 : 1));
  const groups: { page: number; annotations: AnnotationRecord[] }[] = [];
  for (const { record } of placed) {
    if (groups.at(-1)?.page !== record.page) groups.push({ page: record.page, annotations: [] });
    groups.at(-1)!.annotations.push(record);
  }
  return groups;
}

function topLeft({ geometry, strokes }: AnnotationRecord): readonly [number, number] {
  if ('point' in geometry) return geometry.point;
  if ('box' in geometry) return [geometry.box.x, geometry.box.y];
  if ('quads' in geometry) return smallest(geometry.quads.map(([x, y]) => [x, y]));
  const [x, y] = smallest(decodeStrokes(strokes ?? '').filter((_, number) => !geometry.erased.includes(number)).flat());
  return [x + geometry.dx, y + geometry.dy];
}
const smallest = (points: readonly (readonly [number, number])[]) =>
  points.reduce<[number, number]>(([x, y], point) => [Math.min(x, point[0]), Math.min(y, point[1])], [Infinity, Infinity]);
