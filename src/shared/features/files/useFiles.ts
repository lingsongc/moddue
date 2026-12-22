// A folder's name and files (a module's, or General's with null), whether the folder is available offline on this device and
// whether a Google account is connected, refreshed whenever saved data changes.
import { useLocalQuery } from '../../data/localQueries';
import { attachmentRepository } from './data-access/attachmentStore';
import type { ListedFile } from './data-access/attachmentRepository';

export function useFiles(moduleId: string | null) {
  return useLocalQuery<{ name: string; files: ListedFile[]; availableOffline: boolean; connected: boolean }>(['attachments', moduleId ?? 'general'], async () => {
    const { files, modules, offlineFolders, connected } = await attachmentRepository.list();
    const module = modules.find(item => item.id === moduleId);
    return { name: moduleId === null ? 'General' : module?.code ?? module?.name ?? 'Module', files: files.filter(file => file.attachment.moduleId === moduleId), availableOffline: offlineFolders.includes(moduleId), connected };
  });
}

/** Every listed file, for folder counts. */
export function useAllFiles() {
  return useLocalQuery<ListedFile[]>(['attachments'], async () => (await attachmentRepository.list()).files);
}
