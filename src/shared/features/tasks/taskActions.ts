// Edit, status, delete, restore and retry state for one view's tasks, independent of React.
import type { TaskAction } from './components/TaskActionMenu';
import type { EditableTask, TaskRepository } from './data-access/taskRepository';

export type TaskActionsState = { busy: boolean; failure: { retry(): void } | null; deletedId: string | null; editing: EditableTask | null };
export type TaskOutcome = { kind: 'changed' | 'deleted' | 'restored' | 'edit-opened' | 'edit-closed'; id: string };
export type TaskActions = {
  getState(): TaskActionsState;
  subscribe(listener: () => void): () => void;
  act(id: string, action: TaskAction, displayed?: EditableTask): Promise<void>;
  restoreDeleted(): Promise<void>;
  clearFailure(): void;
  editSaved(task: EditableTask): void;
  cancelEdit(): void;
};

export function createTaskActions(repository: Pick<TaskRepository, 'load' | 'change' | 'restore'>, onOutcome: (outcome: TaskOutcome) => void): TaskActions {
  let state: TaskActionsState = { busy: false, failure: null, deletedId: null, editing: null };
  const listeners = new Set<() => void>();
  const update = (change: Partial<TaskActionsState>) => {
    state = { ...state, ...change };
    for (const listener of listeners) listener();
  };

  // Runs one operation at a time. A failure offers the same operation again, or the one it got as far as.
  async function run(operation: (retryWith: (next: () => Promise<void>) => void) => Promise<void>): Promise<void> {
    if (state.busy) return;
    let retry = () => run(operation);
    update({ busy: true, failure: null });
    try {
      await operation(next => { retry = () => run(next); });
      update({ busy: false });
    } catch {
      update({ busy: false, failure: { retry: () => { void retry(); } } });
    }
  }

  const act = (id: string, action: TaskAction, displayed?: EditableTask) => run(async retryWith => {
    const task = displayed ?? await repository.load(id);
    if (!task || task.deleted) throw new Error('Task unavailable');
    if (action === 'edit') {
      update({ editing: task });
      onOutcome({ kind: 'edit-opened', id });
      return;
    }
    // A retry repeats the exact request, so a change that was saved without its confirmation isn't applied twice.
    const requestId = crypto.randomUUID();
    const change = async () => {
      await repository.change(task, action === 'delete' ? { kind: 'delete' } : { kind: 'patch', fields: { status: action.moveTo } }, requestId);
      if (action === 'delete') update({ deletedId: id });
      onOutcome({ kind: action === 'delete' ? 'deleted' : 'changed', id });
    };
    retryWith(change);
    await change();
  });

  const closeEditor = () => {
    if (!state.editing) return;
    const { id } = state.editing.record;
    update({ editing: null });
    onOutcome({ kind: 'edit-closed', id });
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    act,
    restoreDeleted: () => run(async () => {
      const id = state.deletedId;
      if (!id) return;
      await repository.restore(id);
      update({ deletedId: null });
      onOutcome({ kind: 'restored', id });
    }),
    clearFailure: () => update({ failure: null }),
    // A save that finishes after its form was cancelled must not close the editor opened since.
    editSaved: task => { if (state.editing === task) closeEditor(); },
    cancelEdit: closeEditor,
  };
}
