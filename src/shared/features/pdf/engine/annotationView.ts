// The page's side of a PDF's annotations: shows records on the page, and reports what the person changed as records. Nothing
// outside this folder sees the library's own form, so the library can be replaced.
import type { ClientDocumentSync, SyncRecord } from '@embedpdf/engine';
import type { AnnotationRecord } from '../domain/annotation';
import { isAllErased, recordOfMark, strokeCount, strokeLook, strokeName, withoutStrokes, withStroke, type StrokeLook } from '../domain/drawingStrokes';
import { pictureImage, type PdfPictures, type PictureImage } from '../pdfPictures';
import type { StrokeGroup } from '../strokeGroups';
import { fromLibrary, newDrawing, strokeFromLibrary, toLibrary, type LibraryAnnotation, type PdfPage } from './annotationMapping';

export interface AnnotationView {
  /** Adds, changes and removes annotations outside undo. One that can't be shown is left out. */
  show(changes: { put: readonly AnnotationRecord[]; remove: readonly string[] }): Promise<void>;
  /** Each finished user action, undo and redo included; null for a removed annotation. */
  onChange(listener: (changes: readonly { id: string; annotation: AnnotationRecord | null }[]) => void): () => void;
  /** Annotations being drawn, moved or typed in. */
  busy(): ReadonlySet<string>;
  /** Called when annotations stop being busy, after what changed was reported. */
  onIdle(listener: () => void): () => void;
  allowEditing(allowed: boolean): void;
}

/** The part of the view that follows the person's hand, which needs the open viewer. */
export type AnnotationActivity = Pick<AnnotationView, 'busy' | 'onIdle' | 'allowEditing'>;

type AnnotationViewOptions = {
  sync: ClientDocumentSync;
  /** The PDF's pages in order. */
  pages: readonly PdfPage[];
  attachmentId: string;
  /** Marks annotations as made here, which is what lets them be changed. */
  userId: string;
  activity: AnnotationActivity;
  /** Every stroke of a drawing just made, by its ID, because its strokes reach the page one after another. */
  drawingOf(id: string): Pick<StrokeGroup<unknown>, 'style' | 'strokes'> | undefined;
  pictures: Pick<PdfPictures, 'get' | 'wait' | 'stopWaiting' | 'onArrived' | 'imageOf'>;
  /** The person made something a record can't hold, and it was taken off the page again. */
  onLeftOut(): void;
};

// Of two changes with the same number the library keeps the later name in the alphabet, and the person's own start with "local".
const session = 'app';

/** One see-through pixel. It holds the place of a picture whose image isn't here yet, so marks made over the picture stay over it. */
const standIn = pictureImage(new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), letter => letter.charCodeAt(0))]));

/** One mark to put on the page or, without data, take off it. */
type MarkChange = { name: string; page: PdfPage; data: LibraryAnnotation | null; image?: PictureImage | 'missing' | null; done(): void };

export function createAnnotationView({ sync, pages, attachmentId, userId, activity, drawingOf, pictures, onLeftOut }: AnnotationViewOptions): AnnotationView {
  /** What the page holds, by record ID; one that was removed is kept, because undo brings it back by the same ID. */
  const shown = new Map<string, AnnotationRecord>();
  /** By a mark's name. The library ignores a change whose number isn't above the one it holds, and the person's edits raise that too. */
  const revisions = new Map<string, number>();
  /** The library syncs a stroke or picture made here under an ID of its own, not its name: each by the other. */
  const keys = new Map<string, string>(), names = new Map<string, string>();
  const base = sync.snapshot().then(snapshot => snapshot.base);
  base.catch(() => {});

  const apply = async (found: readonly MarkChange[]) => {
    const missing = await standIn;
    // A stand-in belongs to nobody, so it can't be moved or removed.
    const changes = found.map(({ image, data, ...change }) => image === 'missing' ? { ...change, image: missing, data: data && { ...data, userId: 'nobody' } } : { ...change, image, data });
    const records = changes.map(({ name, page, data, image }): SyncRecord =>
      ({ type: 'annotation', key: { kind: 'named', page: page.ref, name: keys.get(name) ?? name }, rev: { n: (revisions.get(name) ?? 0) + 1, session }, data, resources: image ? { appearance: image.id } : {} }));
    // Copies, because the library may take the bytes over.
    const resources = Object.fromEntries(changes.flatMap(({ image }) => image ? [[image.id, image.bytes.slice()]] : []));
    await sync.apply({ base: await base, records, resources });
    // An edit made meanwhile may already have raised a number further.
    records.forEach(({ rev }, index) => {
      const { name, done } = changes[index];
      if ((revisions.get(name) ?? 0) >= rev.n) return;
      revisions.set(name, rev.n);
      done();
    });
  };

  const setStroke = (record: AnnotationRecord, stroke: number, look: StrokeLook | null) => {
    const { strokeEdits } = shown.get(record.id) ?? withoutStrokes(record);
    shown.set(record.id, withStroke({ ...record, strokeEdits }, stroke, look));
  };
  /** What must change on the page to show a record, of a drawing only the strokes that look different. */
  const changesTo = (record: AnnotationRecord): MarkChange[] => {
    const page = pages[record.page];
    if (!page) return [];
    const marks = new Map(toLibrary(record, page, userId).map(({ name, data }) => [name, data]));
    const image = record.imageId === null ? null : pictures.get(record.imageId) ?? 'missing';
    if (image === 'missing') pictures.wait(record);
    if (record.strokes === null) return [...marks].map(([name, data]) => ({ name, page, data, image, done: () => shown.set(record.id, record) }));
    const before = shown.get(record.id) ?? withoutStrokes(record);
    return Array.from({ length: strokeCount(record) }, (_, stroke) => stroke).flatMap(stroke => {
      const look = strokeLook(record, stroke), name = strokeName(record.id, stroke);
      if (isSameLook(look, strokeLook(before, stroke))) return [];
      return [{ name, page, data: marks.get(name) ?? null, done: () => setStroke(record, stroke, look) }];
    });
  };
  const changesToRemove = (id: string): MarkChange[] => {
    pictures.stopWaiting(id);
    const record = shown.get(id);
    if (!record) return [];
    return record.strokes === null ? [{ name: id, page: pages[record.page], data: null, done: () => {} }] : changesTo(withoutStrokes(record));
  };
  /** Puts a mark back to how it was before a change a record can't hold. */
  const putBack = (name: string, page: PdfPage | undefined, previous: AnnotationRecord | undefined) => {
    const data = previous && page ? toLibrary(previous, page, userId).find(mark => mark.name === name)?.data ?? null : null;
    const image = data && previous?.imageId ? pictures.get(previous.imageId) : null;
    if (page) void apply([{ name, page, data, image, done: () => {} }]).catch(() => {});
    if (!previous) onLeftOut();
  };

  const showNow: AnnotationView['show'] = async ({ put, remove }) => {
    const changes: MarkChange[] = [];
    for (const find of [...put.map(record => () => changesTo(record)), ...remove.map(id => () => changesToRemove(id))]) {
      try { changes.push(...find()); } catch { /* A record that can't be shown is left out. */ }
    }
    if (changes.length === 0) return;
    try {
      await apply(changes);
    } catch {
      // The library refuses them all when one is wrong, so the others go one by one.
      for (const change of changes) await apply([change]).catch(() => {});
    }
  };
  // One after another, because an image can arrive while its stand-in is still being put on the page.
  let showing = Promise.resolve();
  const show: AnnotationView['show'] = changes => showing = showing.then(() => showNow(changes));
  pictures.onArrived(records => { void show({ put: records, remove: [] }); });

  return {
    ...activity,
    show,

    onChange(listener) {
      return sync.onChange(({ records }) => {
        const changes = new Map<string, AnnotationRecord | null>();
        for (const { key, rev, data } of records) {
          if (key.kind !== 'named') continue;
          if (data?.nm && data.nm !== key.name && (recordOfMark(data.nm).stroke !== null || pictures.imageOf(data.nm) !== null)) {
            keys.set(data.nm, key.name);
            names.set(key.name, data.nm);
          }
          const name = names.get(key.name) ?? key.name, { id, stroke } = recordOfMark(name);
          const page = pages.find(({ ref }) => ref.objectNumber === key.page.objectNumber);
          let previous = shown.get(id);
          revisions.set(name, Math.max(revisions.get(name) ?? 0, rev.n));
          if (data === null) {
            if (!previous) continue;
            if (stroke === null) { changes.set(id, null); continue; }
            const left = withStroke(previous, stroke, null);
            shown.set(id, left);
            changes.set(id, isAllErased(left) ? null : left);
            continue;
          }
          let annotation: AnnotationRecord | null = null;
          if (stroke === null) annotation = fromLibrary(data, id, pages, attachmentId, previous, pictures.imageOf(id));
          else {
            const made = previous ? undefined : drawingOf(id);
            if (made) previous = newDrawing(data, id, made, pages, attachmentId) ?? undefined;
            const look = previous && strokeFromLibrary(data, previous, stroke, pages);
            if (previous && look) annotation = withStroke(previous, stroke, look);
          }
          if (annotation) {
            shown.set(id, annotation);
            changes.set(id, annotation);
          } else putBack(name, page, previous);
        }
        if (changes.size > 0) listener([...changes].map(([id, annotation]) => ({ id, annotation })));
      });
    },
  };
}

const isSameLook = (a: StrokeLook | null, b: StrokeLook | null) =>
  a === b || a !== null && b !== null && a.dx === b.dx && a.dy === b.dy && a.color === b.color && a.width === b.width && a.note === b.note;
