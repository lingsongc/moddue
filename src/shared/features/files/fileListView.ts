// Which of a folder's files are shown for a search and type filter, newest first, which file takes focus after one is
// removed, how a file's size reads, and what to say when adding a file fails.
import type { ListedFile } from './data-access/attachmentRepository';
import { FolderDeletedError } from '../../sync/placement';
import { ModuleDeletedError } from '../../sync/liveRecords';
import { StorageFullError } from './data-access/attachmentContentStore';
import { foldText, hasWords, searchWords } from '../notes/noteSearch';
import { fileKind } from './domain/attachment';

export type FileFilter = { query: string; kinds: readonly ('pdf' | 'image')[] };

export function fileListView(files: readonly ListedFile[], { query, kinds }: FileFilter): ListedFile[] {
  const words = searchWords(query);
  return files
    .filter(file => hasWords(foldText(file.attachment.filename), words))
    .filter(file => kinds.length === 0 || kinds.some(kind => fileKind(file.attachment.mimeType) === kind))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function formatFileSize(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  if (megabytes >= 1024) return `${(megabytes / 1024).toFixed(1)} GB`;
  if (megabytes >= 1) return `${megabytes.toFixed(1)} MB`;
  return bytes === 0 ? '0 KB' : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function addFileProblem(error: unknown): string {
  if (error instanceof StorageFullError) return error.message;
  if (error instanceof ModuleDeletedError || error instanceof FolderDeletedError) return 'This folder was deleted, so nothing can be added to it.';
  if (error instanceof Error && /^(Moddue can add|Files can be up to|This file is empty)/.test(error.message)) return error.message;
  return 'Couldn’t add this file. Try again.';
}
