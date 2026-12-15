// Event storage, kept by the shared module item repository.
import { createModuleItemRepository, type EditableItem, type ListedItem, type ModuleItemRepository, type ModuleItemRepositoryOptions } from '../../entries/data-access/moduleItemRepository';
import { newEventSchema, type NewEvent } from '../domain/event';
import type { ModuleRecord } from '../../academic/domain/academicRecords';

export type ListedEvent = ListedItem<'event'>;
export type EditableEvent = EditableItem<'event'>;
export interface EventRepository extends Omit<ModuleItemRepository<'event', NewEvent>, 'list'> {
  list(): Promise<{ events: ListedEvent[]; modules: ModuleRecord[] }>;
}

export function createEventRepository(databaseName?: string, options?: ModuleItemRepositoryOptions): EventRepository {
  const repository = createModuleItemRepository('event', newEventSchema, databaseName, options);
  return { ...repository, list: async () => {
    const { items, modules } = await repository.list();
    return { events: items, modules };
  } };
}
