// Gets the image of a picture back out of an editable copy that Moddue made: a JPEG as the very file that went in, anything else
// as a PNG with the same pixels.
import type { Annotation, DocumentHandle, localEngine } from '@embedpdf/engine';
import { maxPictureEdge } from '../preparePicture';

type Stamp = Extract<Annotation, { subtype: 'stamp' }>;

/** Tells Moddue's pictures from other apps' stamps, which can hold anything. */
export const pictureLabel = 'ModduePicture';

/** Null for a picture that another app changed, so it no longer fills its box. */
export async function imageInCopy(engine: ReturnType<typeof localEngine>, doc: DocumentHandle, mark: Stamp): Promise<Blob | null> {
  const page = await doc.page(mark.page).annotations.exportAppearance([mark.ref]);
  const { width, height, jpeg } = imageIn(page);
  if (!width || !height || Math.max(width, height) > maxPictureEdge) return null;
  if (jpeg) return new Blob([jpeg], { type: 'image/jpeg' });
  const alone = await engine.open({ kind: 'bytes', bytes: page });
  try {
    const [{ ref }] = (await alone.pages.list()).pages;
    const image = await alone.page(ref).render.image({ viewport: { kind: 'width', width }, format: 'png', background: 'transparent',
      rotation: ((360 - (mark.rotation ?? 0)) % 360) as 0 | 90 | 180 | 270 });
    return image.width === width && image.height === height ? new Blob([await (await image.blob()).arrayBuffer()], { type: 'image/png' }) : null;
  } finally {
    await alone.close();
  }
}

/** The image's own size, and its file when it is a JPEG, which a PDF keeps whole. */
function imageIn(page: Uint8Array): { width: number; height: number; jpeg: Uint8Array<ArrayBuffer> | null } {
  const text = new TextDecoder('latin1').decode(page);
  for (const found of text.matchAll(/<<((?:[^<>]|<<[^<>]*>>|<[^<>]*>)*)>>\s*stream\r?\n/g)) {
    const [whole, entries] = found;
    if (!/\/Subtype\s*\/Image\b/.test(entries)) continue;
    const number = (name: string) => Number(new RegExp(`/${name}\\s+(\\d+)(?!\\s+\\d+\\s+R)`).exec(entries)?.[1] ?? 0);
    const start = found.index + whole.length, contents = page.slice(start, start + number('Length'));
    const isJpeg = /\/Filter\s*\[?\s*\/DCTDecode/.test(entries) && contents[0] === 0xff && contents[1] === 0xd8;
    return { width: number('Width'), height: number('Height'), jpeg: isJpeg ? contents : null };
  }
  return { width: 0, height: 0, jpeg: null };
}
