// Gets the images of a PDF's pictures, downloading the ones that aren't on this device where that is allowed.
import { attachmentRepository } from '../../files/data-access/attachmentStore';
import { ensureContents } from '../../files/openFile';
import type { AnnotationRecord } from '../domain/annotation';
import { readPdfBytes } from '../engine/pdfEngine';
import { pictureImage, type PictureImage } from '../pdfPictures';

type Allowed = { /** The person agreed to use mobile data. */ confirmed: boolean };

export async function openPicture(imageId: string, allowed: Allowed): Promise<{ outcome: 'ok'; contents: Blob } | { outcome: 'confirm'; size: number } | { outcome: 'missing' }> {
  const [file] = (await attachmentRepository.listByIds([imageId])).files;
  const ready = file && await ensureContents(file, allowed);
  if (ready?.outcome === 'confirm') return ready;
  if (ready?.outcome !== 'ok') return { outcome: 'missing' };
  return { outcome: 'ok', contents: new Blob([new Uint8Array(await readPdfBytes(ready.contents.source))], { type: file.attachment.mimeType }) };
}

/** Every image these annotations need, by its ID. */
export async function openPictures(records: readonly AnnotationRecord[], allowed: Allowed):
  Promise<{ outcome: 'ok'; images: Map<string, PictureImage> } | { outcome: 'confirm'; size: number } | { outcome: 'missing' }> {
  const images = new Map<string, PictureImage>();
  let toConfirm = 0;
  for (const imageId of new Set(records.flatMap(record => record.imageId ?? []))) {
    const opened = await openPicture(imageId, allowed);
    if (opened.outcome === 'missing') return opened;
    if (opened.outcome === 'confirm') toConfirm += opened.size;
    else images.set(imageId, await pictureImage(opened.contents));
  }
  return toConfirm > 0 ? { outcome: 'confirm', size: toConfirm } : { outcome: 'ok', images };
}
