// Edit, status, delete, restore, conflict review and retry state for one view's tasks and events, independent of React.
import type { TaskAction } from '../tasks/components/TaskActionMenu';
import type { EditableEvent, EventRepository } from '../events/data-access/eventRepository';
import type { EventRecord } from '../events/domain/event';
import type { RecordEdit } from '../../sync/recordDocument';
import type { EditableTask, TaskRepository } from '../tasks/data-access/taskRepository';
import type { TaskRecord } from '../tasks/domain/task';

export type EntryKind = 'task' | 'event';
export type EntryRef = { kind: EntryKind; id: string };
export type EditableEntry = { kind: 'task'; item: EditableTask } | { kind: 'event'; item: EditableEvent };
export type SavedEntry = { kind: 'task'; record: TaskRecord } | { kind: 'event'; record: EventRecord };
type Writes<T extends TaskRepository | EventRepository> = Pick<T, 'load' | 'change' | 'restore'>;
type EntryRepositories = { task: Writes<TaskRepository>; event: Writes<EventRepository> };

export type TaskActionsState = { busy: boolean; failure: { retry(): void } | null; editing: EditableEntry | null; reviewing: EditableEntry | null };
export type TaskOutcome = { kind: 'changed' | 'deleted' | 'restored' | 'edit-opened' | 'edit-closed' | 'review-opened'; entry: EntryRef };
export type TaskActions = {
  getState(): TaskActionsState;
  subscribe(listener: () => void): () => void;
  act(entry: EntryRef, action: TaskAction, displayed?: EditableEntry): Promise<void>;
  /** Waits for any running action. Resolves to false when the restore failed. */
  restore(entry: EntryRef): Promise<boolean>;
  clearFailure(): void;
  editSaved(entry: EditableEntry): void;
  cancelEdit(): void;
  /** Saves the values chosen in the open review, based on the version it shows, and closes it. */
  resolve(fields: Record<string, unknown>): Promise<void>;
  cancelReview(): void;
};

export function createTaskActions(repositories: EntryRepositories, onOutcome: (outcome: TaskOutcome) => void): TaskActions {
  let state: TaskActionsState = { busy: false, failure: null, editing: null, reviewing: null };
  const listeners = new Set<() => void>();
  const update = (change: Partial<TaskActionsState>) => {
    state = { ...state, ...change };
    for (const listener of listeners) listener();
  };

  // Settles when the operation now running ends, for what must wait its turn.
  let running: Promise<void> = Promise.resolve();
  const occupy = <T>(work: Promise<T>): Promise<T> => {
    running = work.then(() => {}, () => {});
    return work;
  };

  // Runs one operation at a time. A failure offers the same operation again, or the one it got as far as.
  async function run(operation: (retryWith: (next: () => Promise<void>) => void) => Promise<void>): Promise<void> {
    if (state.busy) return;
    let retry = () => run(operation);
    update({ busy: true, failure: null });
    await occupy(operation(next => { retry = () => run(next); })
      .then(() => update({ busy: false }), () => update({ busy: false, failure: { retry: () => { void retry(); } } })));
  }

  async function load({ kind, id }: EntryRef): Promise<EditableEntry | null> {
    if (kind === 'task') {
      const item = await repositories.task.load(id);
      return item && { kind, item };
    }
    const item = await repositories.event.load(id);
    return item && { kind, item };
  }

  const write = ({ kind, item }: EditableEntry, edit: RecordEdit, requestId: string) =>
    kind === 'task' ? repositories.task.change(item, edit, requestId) : repositories.event.change(item, edit, requestId);

  const act = (entry: EntryRef, action: TaskAction, displayed?: EditableEntry) => run(async retryWith => {
    const editable = displayed ?? await load(entry);
    if (!editable || editable.item.deleted) throw new Error('Entry unavailable');
    if (action === 'edit') {
      update({ editing: editable });
      onOutcome({ kind: 'edit-opened', entry });
      return;
    }
    if (action === 'review') {
      // The conflict may have been resolved on another device since the row was drawn.
      if (!editable.item.conflicts) return;
      update({ reviewing: editable });
      onOutcome({ kind: 'review-opened', entry });
      return;
    }
    if (action !== 'delete' && editable.kind === 'event') throw new Error('An event has no status to change');
    // A retry repeats the exact request, so a change that was saved without its confirmation isn't applied twice.
    const requestId = crypto.randomUUID();
    const change = async () => {
      await write(editable, action === 'delete' ? { kind: 'delete' } : { kind: 'patch', fields: { status: action.moveTo } }, requestId);
      onOutcome({ kind: action === 'delete' ? 'deleted' : 'changed', entry });
    };
    retryWith(change);
    await change();
  });

  // Keeping the same choices again repeats the exact request, in case the first was saved without its confirmation.
  let attempt: { reviewing: EditableEntry | null; chosen: string; requestId: string } | null = null;
  const resolve = (fields: Record<string, unknown>) => {
    const { reviewing } = state;
    const chosen = JSON.stringify(fields);
    if (attempt?.reviewing !== reviewing || attempt.chosen !== chosen) attempt = { reviewing, chosen, requestId: crypto.randomUUID() };
    const { requestId } = attempt;
    return run(async () => {
      if (!reviewing) return;
      await write(reviewing, { kind: 'patch', fields }, requestId);
      // The review may have been cancelled while this was saving.
      if (state.reviewing === reviewing) update({ reviewing: null });
    });
  };

  const closeEditor = () => {
    if (!state.editing) return;
    const { kind, item } = state.editing;
    update({ editing: null });
    onOutcome({ kind: 'edit-closed', entry: { kind, id: item.record.id } });
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    act,
    async restore(entry) {
      // Restore is pressed on a toast that closes at once, so it waits for a running action instead of failing.
      while (state.busy) await running;
      update({ busy: true });
      try {
        await occupy<unknown>(repositories[entry.kind].restore(entry.id));
      } catch {
        return false;
      } finally {
        update({ busy: false });
      }
      onOutcome({ kind: 'restored', entry });
      return true;
    },
    clearFailure: () => update({ failure: null }),
    // A save that finishes after its form was cancelled must not close the editor opened since.
    editSaved: entry => { if (state.editing === entry) closeEditor(); },
    cancelEdit: closeEditor,
    resolve,
    cancelReview: () => update({ reviewing: null, failure: null }),
  };
}
