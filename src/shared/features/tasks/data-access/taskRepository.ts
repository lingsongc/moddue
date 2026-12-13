// Task storage, kept by the shared module item repository.
import { createModuleItemRepository, type EditableItem, type ListedItem, type ModuleItemRepository, type ModuleItemRepositoryOptions } from '../../entries/data-access/moduleItemRepository';
import { newTaskSchema, type NewTask } from '../domain/task';
import type { ModuleRecord } from '../../academic/domain/academicRecords';

export type { NewTask } from '../domain/task';
export type ListedTask = ListedItem<'task'>;
export type EditableTask = EditableItem<'task'>;
export type TaskListData = { tasks: ListedTask[]; modules: ModuleRecord[] };
export interface TaskRepository extends Omit<ModuleItemRepository<'task', NewTask>, 'list'> {
  list(): Promise<TaskListData>;
}

export function createTaskRepository(databaseName?: string, options?: ModuleItemRepositoryOptions): TaskRepository {
  const repository = createModuleItemRepository('task', newTaskSchema, databaseName, options);
  return { ...repository, list: async () => {
    const { items, modules } = await repository.list();
    return { tasks: items, modules };
  } };
}
