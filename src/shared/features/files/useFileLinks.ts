// The live tasks, events and notes a file is linked to, and which notes have it in their text, refreshed whenever saved data
// changes.
import { useLocalQuery } from '../../data/localQueries';
import { linkRepository } from './data-access/attachmentStore';
import type { LinkSource } from './domain/contentLink';

export function useFileLinks(attachmentId: string) {
  return useLocalQuery<{ sources: LinkSource[]; notesHolding: string[] }>(['attachments', 'links', 'file', attachmentId],
    async () => ({ sources: await linkRepository.sourcesOf(attachmentId), notesHolding: await linkRepository.notesHolding(attachmentId) }));
}
