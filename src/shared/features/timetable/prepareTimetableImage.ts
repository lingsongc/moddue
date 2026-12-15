// Turns a timetable image the user chose into the JPEG the parsing service accepts: at most 1 MB with a long edge of at
// most 1,600 px. The image is always redrawn, which applies its rotation, flattens transparency to white and drops its
// metadata, such as the place it was taken.
import { maxImageBytes as maxBytes, maxImageEdge as maxEdge } from './parsingContract';

// Smaller sizes and lower qualities are tried only when the one before is still too big, so text stays as sharp as it can.
const sizeSteps = [1, 0.75, 0.55];
const qualitySteps = [0.85, 0.7, 0.55];

export type DecodedImage = {
  width: number;
  height: number;
  encode(width: number, height: number, quality: number): Promise<Blob>;
  close(): void;
};

export type PreparedImage = { ok: true; jpeg: Blob } | { ok: false; reason: 'unreadable' | 'too_large' };

export async function prepareTimetableImage(
  file: Blob,
  decode: (file: Blob) => Promise<DecodedImage> = decodeInBrowser,
): Promise<PreparedImage> {
  let image: DecodedImage;
  try {
    image = await decode(file);
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  try {
    if (!(image.width > 0 && image.height > 0)) return { ok: false, reason: 'unreadable' };
    // Large images shrink to the edge limit; small ones are never enlarged.
    const fit = Math.min(1, maxEdge / Math.max(image.width, image.height));
    for (const step of sizeSteps) {
      const width = Math.max(1, Math.round(image.width * fit * step));
      const height = Math.max(1, Math.round(image.height * fit * step));
      for (const quality of qualitySteps) {
        const jpeg = await image.encode(width, height, quality);
        if (jpeg.size <= maxBytes) return { ok: true, jpeg };
      }
    }
    return { ok: false, reason: 'too_large' };
  } catch {
    return { ok: false, reason: 'unreadable' };
  } finally {
    image.close();
  }
}

// Browser decoding and encoding. Browsers that can't decode the format, such as HEIC on some devices, make it throw.
async function decodeInBrowser(file: Blob): Promise<DecodedImage> {
  const bitmap = await createImageBitmap(file);
  return {
    width: bitmap.width,
    height: bitmap.height,
    async encode(width, height, quality) {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas is not available');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);
      const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality });
      if (jpeg.type !== 'image/jpeg') throw new Error('JPEG is not supported');
      return jpeg;
    },
    close: () => bitmap.close(),
  };
}
