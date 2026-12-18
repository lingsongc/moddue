// A folder's files (a module's, or General's with null), whether the folder is available offline on this device and
// whether a Google account is connected, refreshed whenever saved data changes.
import { useLocalQuery } from '../../data/localQueries';
import { attachmentRepository } from './data-access/attachmentStore';
import type { ListedFile } from './data-access/attachmentRepository';

export function useFiles(moduleId: string | null) {
  return useLocalQuery<{ files: ListedFile[]; availableOffline: boolean; connected: boolean }>(['attachments', moduleId ?? 'general'], async () => {
    const { files, offlineFolders, connected } = await attachmentRepository.list();
    return { files: files.filter(file => file.attachment.moduleId === moduleId), availableOffline: offlineFolders.includes(moduleId), connected };
  });
}

/** Every listed file, for folder counts. */
export function useAllFiles() {
  return useLocalQuery<ListedFile[]>(['attachments'], async () => (await attachmentRepository.list()).files);
}
