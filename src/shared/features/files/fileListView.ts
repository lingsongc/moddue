// Which of a folder's files are shown for a search and type filter, newest first, which file takes focus after one is
// removed, and how a file's size reads.
import type { ListedFile } from './data-access/attachmentRepository';
import { fileKind } from './domain/attachment';

export type FileFilter = { query: string; kind: 'all' | 'pdf' | 'image' };

export function fileListView(files: readonly ListedFile[], { query, kind }: FileFilter): ListedFile[] {
  const search = query.trim().toLocaleLowerCase();
  return files
    .filter(file => !search || file.attachment.filename.toLocaleLowerCase().includes(search))
    .filter(file => kind === 'all' || (file.version !== null && fileKind(file.version.mimeType) === kind))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function focusAfterRemoval(shownIds: readonly string[], removedId: string): string | null {
  const index = shownIds.indexOf(removedId);
  if (index === -1) return null;
  return shownIds[index + 1] ?? shownIds[index - 1] ?? null;
}

export function formatFileSize(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  if (megabytes >= 1024) return `${(megabytes / 1024).toFixed(1)} GB`;
  if (megabytes >= 1) return `${megabytes.toFixed(1)} MB`;
  return bytes === 0 ? '0 KB' : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
