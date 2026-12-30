// A copy of a stored PDF with its annotations in it, made from the original and the saved annotations and never kept, and the
// annotations that a PDF already has when it is added.
import { annotationRepository } from './data-access/annotationStore';
import type { AnnotationRecord } from './domain/annotation';
import { makeAnnotatedCopy, type AnnotatedCopy, type CopyForm } from './engine/annotatedCopy';
import { pdfEngine, readPdfBytes, type PdfSource } from './engine/pdfEngine';
import { takeAnnotations } from './engine/fileAnnotations';

/** password: what the person typed for a protected PDF; without it the outcome is password. */
export async function annotatedPdf(attachmentId: string, source: PdfSource, { form, password }: { form: CopyForm; password?: string | null }):
  Promise<AnnotatedCopy | { outcome: 'unannotated' }> {
  const records = await annotationRepository.list(attachmentId);
  if (records.length === 0) return { outcome: 'unannotated' };
  return copyWithAnnotations(source, records, { form, password });
}

/** The same with annotations already read. */
export async function copyWithAnnotations(source: PdfSource, records: readonly AnnotationRecord[], { form, password }: { form: CopyForm; password?: string | null }): Promise<AnnotatedCopy> {
  return makeAnnotatedCopy(pdfEngine(), { bytes: await readPdfBytes(source), records, form, password });
}

/** What a PDF with annotations is stored as, apart from the ones that can be edited here; null for one with none of those. */
export async function apartFromAnnotations(contents: Blob, attachmentId: string): Promise<{ contents: Blob; annotations: AnnotationRecord[] } | null> {
  const taken = await takeAnnotations(pdfEngine(), new Uint8Array(await contents.arrayBuffer()), attachmentId);
  return taken && { contents: new Blob([taken.bytes], { type: 'application/pdf' }), annotations: taken.records };
}
