// The page's side of a PDF's annotations: shows records on the page, and reports what the person changed as records. Nothing
// outside this folder sees the library's own form, so the library can be replaced.
import type { ClientDocumentSync, SyncRecord } from '@embedpdf/engine';
import type { AnnotationRecord } from '../domain/annotation';
import { fromLibrary, toLibrary, type PdfPage } from './annotationMapping';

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
  /** The person made something a record can't hold, and it was taken off the page again. */
  onLeftOut(): void;
};

// Of two changes with the same number the library keeps the later name in the alphabet, and the person's own start with "local".
const session = 'app';

export function createAnnotationView({ sync, pages, attachmentId, userId, activity, onLeftOut }: AnnotationViewOptions): AnnotationView {
  /** What the page holds, by ID; a removed annotation keeps its last record, because undo brings it back by the same ID. */
  const shown = new Map<string, AnnotationRecord>();
  /** The library ignores a change whose number isn't above the one it holds, and the person's edits raise that too. */
  const revisions = new Map<string, number>();
  const base = sync.snapshot().then(snapshot => snapshot.base);
  base.catch(() => {});

  const next = (id: string, page: PdfPage, data: SyncRecord['data']): SyncRecord =>
    ({ type: 'annotation', key: { kind: 'named', page: page.ref, name: id }, rev: { n: (revisions.get(id) ?? 0) + 1, session }, data, resources: {} });

  const apply = async (changes: readonly { id: string; page: PdfPage; record: AnnotationRecord | null }[]) => {
    const records = changes.map(({ id, page, record }) => next(id, page, record && toLibrary(record, page, userId)));
    await sync.apply({ base: await base, records, resources: {} });
    // An edit made meanwhile may already have raised a number further.
    records.forEach(({ rev }, index) => {
      const { id, record } = changes[index];
      if ((revisions.get(id) ?? 0) >= rev.n) return;
      revisions.set(id, rev.n);
      if (record) shown.set(id, record);
    });
  };

  return {
    ...activity,

    async show({ put, remove }) {
      const changes = [
        ...put.map(record => ({ id: record.id, page: pages[record.page], record })),
        ...remove.flatMap(id => { const record = shown.get(id); return record ? [{ id, page: pages[record.page], record: null }] : []; }),
      ].filter(change => change.page !== undefined);
      if (changes.length === 0) return;
      try {
        await apply(changes);
      } catch {
        // The library refuses them all when one is wrong, so the others go one by one.
        for (const change of changes) await apply([change]).catch(() => {});
      }
    },

    onChange(listener) {
      return sync.onChange(({ records }) => {
        const changes: { id: string; annotation: AnnotationRecord | null }[] = [];
        for (const { key, rev, data } of records) {
          if (key.kind !== 'named') continue;
          const id = key.name, previous = shown.get(id);
          revisions.set(id, Math.max(revisions.get(id) ?? 0, rev.n));
          if (data === null) {
            if (previous) changes.push({ id, annotation: null });
            continue;
          }
          const annotation = fromLibrary(data, id, pages, attachmentId, previous);
          if (annotation) {
            shown.set(id, annotation);
            changes.push({ id, annotation });
            continue;
          }
          const page = pages.find(({ ref }) => ref.objectNumber === key.page.objectNumber);
          if (page) void apply([{ id, page, record: previous ?? null }]).catch(() => {});
          if (!previous) onLeftOut();
        }
        if (changes.length > 0) listener(changes);
      });
    },
  };
}
