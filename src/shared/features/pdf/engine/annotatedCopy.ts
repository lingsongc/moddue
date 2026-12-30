// Makes a copy of a PDF with annotations in it. It works on its own copy of the original, never on the PDF open in the viewer.
import type { localEngine } from '@embedpdf/engine';
import type { AnnotationRecord } from '../domain/annotation';
import { annotationScope, toLibrary } from './annotationMapping';

/** drawn: marks become part of the page, which every PDF app shows; editable: they stay annotations, which some apps hide. */
export type CopyForm = 'drawn' | 'editable';
export type AnnotatedCopy = { outcome: 'ok'; bytes: Uint8Array<ArrayBuffer> } | { outcome: 'password' | 'failed' };

/** The engine takes the bytes over. A copy that would miss an annotation counts as failed. */
export async function makeAnnotatedCopy(engine: ReturnType<typeof localEngine>, { bytes, records, form, password }: {
  bytes: Uint8Array; records: readonly AnnotationRecord[]; form: CopyForm; password?: string | null;
}): Promise<AnnotatedCopy> {
  try {
    const userId = crypto.randomUUID();
    const doc = await engine.open({ kind: 'bytes', bytes }, { sync: 'client', scope: annotationScope, identity: { userId }, ...password != null && { password } });
    try {
      const { pages } = await doc.pages.list();
      const placed = records.map(record => ({ record, page: pages[record.page] }));
      if (placed.some(({ page }) => !page)) return { outcome: 'failed' };
      const { base } = await doc.sync.snapshot();
      await doc.sync.apply({ base, resources: {}, records: placed.map(({ record, page }) => ({ type: 'annotation' as const,
        key: { kind: 'named' as const, page: page.ref, name: record.id }, rev: { n: 1, session: 'copy' }, data: toLibrary(record, page, userId), resources: {} })) });
      const ids = new Set(records.map(({ id }) => id));
      const added = (await doc.annotations.list()).annotations.filter(({ nm }) => nm && ids.has(nm));
      if (added.length !== records.length) return { outcome: 'failed' };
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
