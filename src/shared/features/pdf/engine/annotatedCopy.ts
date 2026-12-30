// Makes a copy of a PDF with annotations in it. It works on its own copy of the original, never on the PDF open in the viewer.
import type { localEngine } from '@embedpdf/engine';
import type { AnnotationRecord } from '../domain/annotation';
import { straightLines } from '../domain/strokes';
import type { PictureImage } from '../pdfPictures';
import { annotationScope, noteIn, noteSize, toLibrary, type LibraryAnnotation } from './annotationMapping';
import { pictureLabel } from './copiedPictures';

/** drawn: marks become part of the page, which every PDF app shows; editable: they stay annotations, which some apps hide. */
export type CopyForm = 'drawn' | 'editable';
export type AnnotatedCopy = { outcome: 'ok'; bytes: Uint8Array<ArrayBuffer> } | { outcome: 'password' | 'failed' };

/** The engine takes the bytes over. A copy that would miss an annotation counts as failed. */
export async function makeAnnotatedCopy(engine: ReturnType<typeof localEngine>, { bytes, records, pictures, form, password }: {
  bytes: Uint8Array; records: readonly AnnotationRecord[];
  /** The images of the pictures, by ID. */
  pictures: ReadonlyMap<string, PictureImage>; form: CopyForm; password?: string | null;
}): Promise<AnnotatedCopy> {
  try {
    const userId = crypto.randomUUID();
    const doc = await engine.open({ kind: 'bytes', bytes }, { sync: 'client', scope: annotationScope, identity: { userId }, ...password != null && { password } });
    try {
      const { pages } = await doc.pages.list();
      if (records.some(({ page, imageId }) => !pages[page] || imageId !== null && !pictures.has(imageId))) return { outcome: 'failed' };
      const placed = records.flatMap(record => toLibrary(record, pages[record.page], userId)
        .flatMap(mark => form === 'drawn' ? withComment(mark, pages[record.page].size) : [mark]).map(mark => ({ ...mark, page: pages[record.page],
          image: mark.data.subtype === 'stamp' && record.imageId !== null ? pictures.get(record.imageId)! : null })));
      const { base } = await doc.sync.snapshot();
      await doc.sync.apply({ base, resources: Object.fromEntries(placed.flatMap(({ image }) => image ? [[image.id, image.bytes.slice()]] : [])), records: placed.map(({ name, data, page, image }) => ({ type: 'annotation' as const,
        key: { kind: 'named' as const, page: page.ref, name }, rev: { n: 1, session: 'copy' }, data: image ? { ...data, name: pictureLabel } as LibraryAnnotation : inPieces(data), resources: image ? { appearance: image.id } : {} })) });
      const names = new Set(placed.map(({ name }) => name));
      const added = (await doc.annotations.list()).annotations.filter(({ nm }) => nm && names.has(nm));
      if (added.length !== names.size) return { outcome: 'failed' };
      if (form === 'drawn') {
        for (const { ref } of pages) {
          // A comment's text can only be read as an annotation.
          const marks = added.filter(({ page, subtype }) => page.objectNumber === ref.objectNumber && subtype !== 'text');
          if (marks.length === 0) continue;
          const { results } = await doc.page(ref).annotations.flatten(marks.map(mark => mark.ref));
          if (results.length !== marks.length || results.some(({ status }) => status !== 'applied')) return { outcome: 'failed' };
        }
      }
      return { outcome: 'ok', bytes: new Uint8Array(await doc.download()) };
    } finally {
      await doc.close();
    }
  } catch (error) {
    return { outcome: (error as { code?: string }).code === 'DocPasswordRequired' ? 'password' : 'failed' };
  }
}

/** A mark that becomes part of the page can't hold its note, so a comment beside it does. */
function withComment(mark: { name: string; data: LibraryAnnotation }, page: { width: number; height: number }): { name: string; data: LibraryAnnotation }[] {
  const { name, data } = mark, note = data.subtype === 'text' ? null : noteIn(data);
  if (note === null) return [mark];
  const { contents: _, ...bare } = data as LibraryAnnotation & { contents?: string };
  const corners = cornersOf(data), right = Math.max(...corners.map(({ x }) => x)), top = Math.min(...corners.map(({ y }) => y));
  const within = (place: number, room: number) => Math.max(0, Math.min(place, room - noteSize));
  return [{ name, data: bare as LibraryAnnotation }, { name: `${name}/note`, data: { page: data.page, nm: `${name}/note`, reply: null, userId: data.userId, createdAt: data.createdAt,
    ...data.author && { author: data.author }, subtype: 'text', opacity: 1, color: 'color' in data ? data.color : undefined, contents: note, icon: 'comment', noZoom: true, noRotate: true,
    rect: { x: within(right + 4, page.width), y: within(top, page.height), width: noteSize, height: noteSize } } as unknown as LibraryAnnotation }];
}

function cornersOf(data: LibraryAnnotation): { x: number; y: number }[] {
  if ('quadPoints' in data && data.quadPoints) return data.quadPoints.flatMap(({ upperLeft, upperRight, lowerRight, lowerLeft }) => [upperLeft, upperRight, lowerRight, lowerLeft]);
  if (data.subtype === 'ink') return data.inkList.flat();
  if (data.subtype === 'line') return [data.linePoints.start, data.linePoints.end];
  if (data.subtype === 'polygon' || data.subtype === 'polyline') return data.vertices;
  const { x, y, width, height } = 'box' in data && data.box ? data.box : (data as { rect: { x: number; y: number; width: number; height: number } }).rect;
  return [{ x, y }, { x: x + width, y: y + height }];
}

/** The library refits a longer stroke with curves of its own, which makes small handwriting hard to read, but leaves two points straight. */
function inPieces(data: LibraryAnnotation): LibraryAnnotation {
  // The pieces of a highlighter stroke would show, darker where they meet, and its line is too wide for the curves to matter.
  if (data.subtype !== 'ink' || data.blendMode === 'multiply') return data;
  return { ...data, inkList: data.inkList.flatMap(stroke => {
    const points = straightLines(stroke.map(({ x, y }) => [x, y] as const)).map(([x, y]) => ({ x, y }));
    return points.length < 2 ? [points] : points.slice(1).map((to, i) => [points[i], to]);
  }) };
}
