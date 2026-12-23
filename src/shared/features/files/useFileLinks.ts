// The live tasks, events and notes a file is linked to, refreshed whenever saved data changes.
import { useLocalQuery } from '../../data/localQueries';
import { linkRepository } from './data-access/attachmentStore';
import type { LinkSource } from './domain/contentLink';

export function useFileLinks(attachmentId: string) {
  return useLocalQuery<LinkSource[]>(['attachments', 'links', 'file', attachmentId], () => linkRepository.sourcesOf(attachmentId));
}
