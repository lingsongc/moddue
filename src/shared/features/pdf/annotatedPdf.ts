// A copy of a stored PDF with its annotations in it, made from the original and the saved annotations and never kept, and the
// annotations that a PDF already has when it is added.
import { annotationRepository } from './data-access/annotationStore';
import type { AnnotationRecord } from './domain/annotation';
import { makeAnnotatedCopy, type AnnotatedCopy, type CopyForm } from './engine/annotatedCopy';
import { pdfEngine, readPdfBytes, type PdfSource } from './engine/pdfEngine';
import { takeAnnotations, type TakenPicture } from './engine/fileAnnotations';
import { openPictures } from './data-access/pictureFiles';

type CopyOptions = { form: CopyForm; password?: string | null; confirmed: boolean };
/** confirm: pictures of this size have to be downloaded on mobile data first; no-picture: one can't be had now. */
type CopyWithPictures = AnnotatedCopy | { outcome: 'confirm'; size: number } | { outcome: 'no-picture' };

/** password: what the person typed for a protected PDF; without it the outcome is password. */
export async function annotatedPdf(attachmentId: string, source: PdfSource, options: CopyOptions):
  Promise<CopyWithPictures | { outcome: 'unannotated' }> {
  const records = await annotationRepository.list(attachmentId);
  if (records.length === 0) return { outcome: 'unannotated' };
  return copyWithAnnotations(source, records, options);
}

/** The same with annotations already read. */
export async function copyWithAnnotations(source: PdfSource, records: readonly AnnotationRecord[], { form, password, confirmed }: CopyOptions): Promise<CopyWithPictures> {
  const opened = await openPictures(records, { confirmed });
  if (opened.outcome !== 'ok') return opened.outcome === 'missing' ? { outcome: 'no-picture' } : opened;
  return makeAnnotatedCopy(pdfEngine(), { bytes: await readPdfBytes(source), records, pictures: opened.images, form, password });
}

/** What a PDF with annotations is stored as, apart from the ones that can be edited here; null for one with none of those. */
export async function apartFromAnnotations(contents: Blob, attachmentId: string): Promise<{ contents: Blob; annotations: AnnotationRecord[]; pictures: TakenPicture[] } | null> {
  const taken = await takeAnnotations(pdfEngine(), new Uint8Array(await contents.arrayBuffer()), attachmentId);
  return taken && { contents: new Blob([taken.bytes], { type: 'application/pdf' }), annotations: taken.records, pictures: taken.pictures };
}
