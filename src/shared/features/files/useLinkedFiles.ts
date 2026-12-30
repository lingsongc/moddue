// The files a task, event or note links to, by name, and whether a Google account is connected, refreshed whenever saved data
// changes. A file in a deleted module stays available here; a deleted file is left out until restored.
import { useLocalQuery } from '../../data/localQueries';
import { attachmentRepository, linkRepository } from './data-access/attachmentStore';
import type { ListedFile } from './data-access/attachmentRepository';
import type { LinkSource } from './domain/contentLink';

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function useLinkedFiles(source: LinkSource) {
  return useLocalQuery<{ files: ListedFile[]; connected: boolean }>(['attachments', 'links', source.type, source.id], async () => {
    const { files, connected } = await attachmentRepository.listByIds(await linkRepository.filesOf(source));
    return { files: [...files]
      .sort((a, b) => collator.compare(a.attachment.filename, b.attachment.filename)), connected };
  });
}
