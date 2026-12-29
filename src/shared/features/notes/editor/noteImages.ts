// Images in notes: which pasted or dropped files are taken, saving each as a file of its own before the note names it, and
// opening one by its file's ID, downloading it first when it isn't on this device.
import { attachmentScheme } from '../../../sync/notes/noteText';
import type { Place } from '../../../sync/placement';
import type { AttachmentRepository, FileContents, ListedFile } from '../../files/data-access/attachmentRepository';
import { fileKind, fileMimeType, newFileError } from '../../files/domain/attachment';
import { addFilesProblem } from '../../files/fileListView';
import type { openFileMessages } from '../../files/openFile';

export type NoteImage = { status: 'ready'; url: string; release(): void } | { status: 'ask'; size: number }
  | { status: 'unavailable'; reason: keyof typeof imageMessages };
export interface NoteImages {
  /** Saves each image and returns the IDs in order; refused says why the first one left out couldn't be added. */
  add(files: readonly Blob[], place: Place): Promise<{ ids: string[]; refused: string | null }>;
  /** Moves images saved but never put in a note to the bin. */
  discard(ids: readonly string[]): Promise<void>;
  /** confirmed: the person agreed to download on mobile data. */
  open(id: string, options?: { confirmed?: boolean }): Promise<NoteImage>;
}
type Ready = Extract<FileContents, { status: 'ok' }>;
type NoteImageOptions = {
  files: Pick<AttachmentRepository, 'add' | 'remove' | 'listByIds'>;
  ensure(file: ListedFile, options: { confirmed: boolean }): Promise<
    { outcome: 'ok'; contents: Ready } | { outcome: 'confirm'; size: number } | { outcome: keyof typeof openFileMessages }>;
  address(source: Ready['source']): { src: string; release(): void };
};

export const imageMessages = {
  missing: 'Image isn’t on this device',
  damaged: 'This image is damaged on this device',
  failed: 'Couldn’t show this image',
  offline: 'You’re offline. Connect to download this image',
  'not-connected': 'Connect Google in Account to download this image',
  'not-uploaded': 'This image hasn’t finished uploading from another device yet',
  'bad-download': 'This image couldn’t be downloaded correctly',
  'download-failed': 'Couldn’t download this image',
  full: 'There isn’t enough space on this device to download this image',
} as const satisfies Record<keyof typeof openFileMessages, string>;

const extensions: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export function createNoteImages({ files, ensure, address }: NoteImageOptions): NoteImages {
  return {
    async add(chosen, place) {
      const ids: string[] = [];
      let refused: string | null = null;
      for (const contents of chosen) {
        const type = fileMimeType(contents instanceof File ? contents.name : '', contents.type);
        if (fileKind(type) !== 'image' || !extensions[type]) {
          refused ??= 'Notes can hold PNG, JPEG and WebP images.';
          continue;
        }
        const problem = newFileError({ type, size: contents.size });
        if (problem) {
          refused ??= problem;
          continue;
        }
        try {
          const filename = (contents instanceof File && contents.name.trim()) || `Image.${extensions[type]}`;
          const saved = await files.add({ id: crypto.randomUUID(), moduleId: place.moduleId, folderId: place.folderId ?? null, embedded: true, filename, contents });
          ids.push(saved.attachment.id);
        } catch (error) {
          refused ??= addFilesProblem([{ name: contents instanceof File && contents.name || 'The image', error }]);
        }
      }
      return { ids, refused };
    },

    async discard(ids) {
      for (const id of ids) await files.remove(id);
    },

    async open(id, { confirmed = false } = {}) {
      try {
        const [file] = (await files.listByIds([id])).files;
        if (!file || fileKind(file.attachment.mimeType) !== 'image') return { status: 'unavailable', reason: 'missing' };
        const result = await ensure(file, { confirmed });
        if (result.outcome === 'confirm') return { status: 'ask', size: result.size };
        if (result.outcome !== 'ok') return { status: 'unavailable', reason: result.outcome };
        const { src, release } = address(result.contents.source);
        return { status: 'ready', url: src, release };
      } catch {
        return { status: 'unavailable', reason: 'failed' };
      }
    },
  };
}

/** The file an image in a note names, or null when it is from the web. */
export const imageFileId = (source: string) => source.startsWith(attachmentScheme) ? source.slice(attachmentScheme.length) : null;

/** The files to take from a paste, or null to paste as usual. Spreadsheets and documents copy a picture of the text beside
 *  the text itself, so the files are taken only when the HTML is nothing more than one image. */
export function pastedFiles({ files, html }: { files: readonly File[]; html: string }): readonly File[] | null {
  if (!files.length) return null;
  const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(style|script|title|xml)\b[\s\S]*?<\/\1>/gi, '');
  const holdsMore = /<(?:table|hr|video|iframe)\b/i.test(visible) || (visible.match(/<img\b/gi) ?? []).length > 1
    || visible.replace(/<[^>]*>/g, '').replace(/&nbsp;|\s/g, '') !== '';
  return holdsMore ? null : files;
}
