// A folder's files (a module's, or General's with null), refreshed whenever saved data changes.
import { useLocalQuery } from '../../data/localQueries';
import { attachmentRepository } from './data-access/attachmentStore';
import type { ListedFile } from './data-access/attachmentRepository';

export function useFiles(moduleId: string | null) {
  return useLocalQuery<ListedFile[]>(['attachments', moduleId ?? 'general'], async () =>
    (await attachmentRepository.list()).files.filter(file => file.attachment.moduleId === moduleId));
}

/** Every listed file, for folder counts. */
export function useAllFiles() {
  return useLocalQuery<ListedFile[]>(['attachments'], async () => (await attachmentRepository.list()).files);
}
