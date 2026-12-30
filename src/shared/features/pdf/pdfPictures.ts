// The images of the open PDF's pictures. It holds the ones on the page, fetches the rest, and keeps a new one until it is saved.
import { sha256Hex } from '../files/data-access/attachmentContentStore';
import type { AnnotationRecord } from './domain/annotation';

/** An image under the name the PDF library knows it by. */
export type PictureImage = { id: `sha256-${string}`; bytes: Uint8Array<ArrayBuffer> };

export const pictureImage = async (contents: Blob): Promise<PictureImage> =>
  ({ id: `sha256-${await sha256Hex(contents)}`, bytes: new Uint8Array(await contents.arrayBuffer()) });

type PdfPicturesOptions = {
  /** The image, downloaded first if it can be; null when it can't be had now. */
  open(imageId: string): Promise<Blob | null>;
  /** Calls back when an image that couldn't be had may have arrived. */
  subscribe(listener: () => void): () => void;
};
export type PdfPictures = ReturnType<typeof createPdfPictures>;

export function createPdfPictures({ open, subscribe }: PdfPicturesOptions) {
  const images = new Map<string, PictureImage>();
  /** New pictures by annotation ID, and the images of those not saved yet. */
  const made = new Map<string, string>(), unsaved = new Map<string, Blob>();
  /** Pictures that can't be shown yet, by annotation ID, and the images already looked for. */
  const waiting = new Map<string, AnnotationRecord>(), lookedFor = new Set<string>(), looking = new Set<string>();
  const arrivals = new Set<(records: AnnotationRecord[]) => void>(), listeners = new Set<() => void>();
  let missing: readonly AnnotationRecord[] = [];

  const publish = () => {
    const now = [...waiting.values()].filter(({ imageId }) => lookedFor.has(imageId!));
    if (now.length === missing.length && now.every((record, index) => record === missing[index])) return;
    missing = now;
    listeners.forEach(listener => listener());
  };
  const hold = async (imageId: string, contents: Blob) => {
    images.set(imageId, await pictureImage(contents));
  };
  const look = async (imageId: string) => {
    if (looking.has(imageId)) return;
    looking.add(imageId);
    try {
      const contents = await open(imageId).catch(() => null);
      if (contents) await hold(imageId, contents);
    } finally { looking.delete(imageId); }
    lookedFor.add(imageId);
    if (images.has(imageId)) {
      const arrived = [...waiting.values()].filter(record => record.imageId === imageId);
      arrived.forEach(({ id }) => waiting.delete(id));
      if (arrived.length > 0) arrivals.forEach(listener => listener(arrived));
    }
    publish();
  };

  return {
    get: (imageId: string) => images.get(imageId) ?? null,
    /** Reports the picture through onArrived once its image is here. */
    wait(record: AnnotationRecord) {
      waiting.set(record.id, record);
      publish();
      void look(record.imageId!);
    },
    stopWaiting(id: string) { if (waiting.delete(id)) publish(); },
    onArrived(listener: (records: AnnotationRecord[]) => void) {
      arrivals.add(listener);
      return () => { arrivals.delete(listener); };
    },

    /** The pictures whose images couldn't be had. The same array until they change. */
    missing: () => missing,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Looks again for missing images whenever one may have arrived. */
    follow: () => subscribe(() => { for (const { imageId } of waiting.values()) void look(imageId!); }),

    /** Takes in a new picture's image, before the picture is put on the page under this annotation ID. */
    async make(id: string, contents: Blob) {
      const imageId = crypto.randomUUID();
      await hold(imageId, contents);
      made.set(id, imageId);
      unsaved.set(imageId, contents);
      return images.get(imageId)!;
    },
    /** The image of a picture made here. */
    imageOf: (id: string) => made.get(id) ?? null,
    unsaved: (imageId: string | null) => imageId === null ? null : unsaved.get(imageId) ?? null,
    saved(imageId: string) { unsaved.delete(imageId); },
  };
}
