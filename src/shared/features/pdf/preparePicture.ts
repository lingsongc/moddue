// Gets a pasted or chosen picture ready to go on a PDF, which can hold only PNG and JPEG. A screenshot stays exactly as it is.
// A very large picture is shrunk, and a camera photo is drawn again, because PDFs ignore which way up it says it is.
import { fileKind, fileMimeType, newFileError } from '../files/domain/attachment';

/** The longest side a stored picture can have, in pixels. */
export const maxPictureEdge = 2500;
const jpegQuality = 0.9;

export type DecodedPicture = { width: number; height: number; close(): void;
  draw(size: { width: number; height: number }, type: 'image/png' | 'image/jpeg'): Promise<Blob> };
export type PictureCodec = (file: Blob) => Promise<DecodedPicture>;
export type PreparedPicture = { outcome: 'ok'; contents: Blob; width: number; height: number } | { outcome: 'refused'; reason: string };

export async function preparePicture(file: Blob, decode: PictureCodec = decodeInBrowser): Promise<PreparedPicture> {
  const type = fileMimeType(file instanceof File ? file.name : '', file.type);
  if (fileKind(type) !== 'image') return { outcome: 'refused', reason: 'PDFs can hold PNG, JPEG and WebP pictures.' };
  const problem = newFileError({ type, size: file.size });
  if (problem) return { outcome: 'refused', reason: problem };
  let picture: DecodedPicture | undefined;
  try {
    picture = await decode(file);
    const scale = Math.min(1, maxPictureEdge / Math.max(picture.width, picture.height));
    const size = { width: Math.max(1, Math.round(picture.width * scale)), height: Math.max(1, Math.round(picture.height * scale)) };
    const isKept = scale === 1 && (type === 'image/png' || type === 'image/jpeg' && !await isCameraPhoto(file));
    if (isKept) return { outcome: 'ok', contents: file.type === type ? file : new Blob([file], { type }), ...size };
    return { outcome: 'ok', contents: await picture.draw(size, type === 'image/jpeg' ? type : 'image/png'), ...size };
  } catch {
    return { outcome: 'refused', reason: 'This picture couldn’t be read.' };
  } finally {
    picture?.close();
  }
}

/** Whether a JPEG carries camera details, which say which way up it is and can say where it was taken. They come first in the file. */
async function isCameraPhoto(file: Blob): Promise<boolean> {
  return new TextDecoder('latin1').decode(await file.slice(0, 128 * 1024).arrayBuffer()).includes('Exif\0\0');
}

async function decodeInBrowser(file: Blob): Promise<DecodedPicture> {
  const bitmap = await createImageBitmap(file);
  return {
    width: bitmap.width,
    height: bitmap.height,
    async draw({ width, height }, type) {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas is not available');
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, width, height);
      return canvas.convertToBlob({ type, quality: jpegQuality });
    },
    close: () => bitmap.close(),
  };
}
