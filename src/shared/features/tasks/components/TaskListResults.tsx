// Status-tab results for a task list, with loading, retry and empty states and task row actions.
import { useEffect, useRef, useState } from 'react';
import { Tabs } from '../../../components/Tabs/Tabs';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TaskRow } from './TaskRow/TaskRow';
import { TaskForm } from './TaskForm';
import { TaskFormDialog } from './TaskFormDialog';
import { TaskFormActions } from './TaskFormActions';
import { TaskDetails } from './TaskDetails';
import { taskRepository } from '../data-access/taskStore';
import type { EditableTask } from '../data-access/taskRepository';
import type { TaskCardAction } from './TaskCard/TaskCard';
import { moduleLabel, type TaskTab } from '../taskList';
import { taskCategories } from '../domain/task';
import type { useTaskControls } from '../useTaskControls';
import styles from './TaskList.module.css';

type Operation = { task: EditableTask; edit: { kind: 'delete' | 'restore' } | { kind: 'patch'; fields: { status: string } }; requestId: string };
export type TaskEditorState = { cancel(): void };
type TaskListResultsProps = { controls: ReturnType<typeof useTaskControls>; presentation: Presentation; onEditingChange?(editor: TaskEditorState | null): void };
const statuses: { id: TaskTab; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'pending', label: 'Pending' }, { id: 'ongoing', label: 'Ongoing' }, { id: 'done', label: 'Completed' },
];

export function TaskListResults({ controls, presentation, onEditingChange }: TaskListResultsProps) {
  const { query, data, tasks, tab, setTab, retry } = controls;
  const [editing, setEditing] = useState<EditableTask | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<EditableTask | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ retry(): void } | null>(null);
  const [deletedId, setDeletedId] = useState<string | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const pending = useRef(false);
  const deletionRequest = useRef('');
  const detailsTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const focusTab = () => requestAnimationFrame(() => result.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus());
  const restoreDetailsFocus = () => requestAnimationFrame(() => {
    if (detailsTrigger.current?.isConnected) detailsTrigger.current.focus();
    else focusTab();
  });
  // A refreshed filter can remove the row that had focus while details were closing.
  useEffect(() => {
    if (!detailsId && !editing && !deleting && detailsTrigger.current && !detailsTrigger.current.isConnected
      && document.activeElement === document.body) focusTab();
  }, [query, detailsId, editing, deleting]);
  const finishEditing = () => {
    setEditing(null);
    if (!detailsId) focusTab();
  };
  useEffect(() => {
    onEditingChange?.(editing ? { cancel: finishEditing } : null);
  }, [editing, onEditingChange]);
  const run = async (operation: Operation) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await taskRepository.change(operation.task, operation.edit, operation.requestId);
      if (!mounted.current) return;
      if (operation.edit.kind === 'delete') { setDeletedId(operation.task.record.id); setDeleting(null); setDetailsId(null); }
      if (operation.edit.kind === 'restore') setDeletedId(null);
      if (!detailsId || operation.edit.kind === 'delete') focusTab();
    } catch {
      if (mounted.current) setFailure({ retry: () => { void run(operation); } });
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const act = async (id: string, action: TaskCardAction | 'restore', displayed?: EditableTask) => {
    if (pending.current) return;
    setFailure(null);
    try {
      const task = displayed ?? await taskRepository.load(id);
      if (!mounted.current) return;
      if (!task || (task.deleted && action !== 'restore')) throw new Error('Task unavailable');
      if (action === 'edit') { setEditing(task); return; }
      if (action === 'delete') { deletionRequest.current = crypto.randomUUID(); setDeleting(task); return; }
      await run({ task, requestId: crypto.randomUUID(), edit: action === 'restore' ? { kind: 'restore' }
        : { kind: 'patch', fields: { status: action.moveTo } } });
    } catch {
      if (mounted.current) setFailure({ retry: () => { void act(id, action, displayed); } });
    }
  };
  const content = query.status === 'loading' ? <p role="status">Loading your tasks…</p>
    : query.status === 'failed' ? <InlineNotice tone="error" action={<Button variant="plain" onPress={retry}>Retry</Button>}>Couldn’t load your tasks on this device.</InlineNotice>
      : tasks.length === 0 ? <p role="status">{data.tasks.length ? 'No tasks match these filters.' : 'No tasks yet. Use Add task to create one.'}</p>
        : <ul className={styles.rows} aria-label="Tasks">
          {tasks.map(({ record }) => {
            const module = data.modules.find(module => module.id === record.moduleId);
            return <li key={record.id}><TaskRow title={record.title} moduleLabel={moduleLabel(module)} moduleColour={module?.colour ?? null}
              typeLabel={taskCategories.find(category => category.id === record.category)?.label ?? record.category}
              status={record.status} deadline={record.deadline} onAction={action => { void act(record.id, action); }}
              onOpen={trigger => { detailsTrigger.current = trigger; setFailure(null); setDetailsId(record.id); }} /></li>;
          })}
        </ul>;

  if (presentation === 'sheet' && editing) return <section className={styles.editor} aria-label="Edit task">
    <TaskForm key={editing.record.id} editing={editing} onSavingChange={setBusy} onSaved={finishEditing}>
      <TaskFormActions label="Save task" saving={busy} />
    </TaskForm>
  </section>;

  return <div ref={result} aria-busy={busy}>
    {failure && <div className={styles.message}><InlineNotice tone="error" announcement="assertive"
      action={<Button variant="plain" onPress={failure.retry} isDisabled={busy}>Retry</Button>}>Couldn’t save or open this task. Your saved data is kept.</InlineNotice></div>}
    {deletedId && <div className={styles.message}><InlineNotice tone="info" announcement="polite"
      action={<Button variant="plain" onPress={() => { void act(deletedId, 'restore'); }} isDisabled={busy}>Restore</Button>}>Task moved to bin.</InlineNotice></div>}
    <Tabs aria-label="Task status" selectedKey={tab} onSelectionChange={key => setTab(String(key) as TaskTab)}
      items={statuses.map(status => ({ ...status, children: content }))} />
    {detailsId && !editing && !deleting && <TaskDetails key={detailsId} taskId={detailsId} modules={data.modules} presentation={presentation}
      busy={busy} failure={failure} onClose={() => { setDetailsId(null); restoreDetailsFocus(); }}
      onAction={(task, action) => { void act(task.record.id, action, task); }} />}
    {editing && <TaskFormDialog key={editing.record.id} isOpen editing={editing} onClose={finishEditing} onSaved={finishEditing} />}
    <DialogOrSheet presentation={presentation} title="Delete task?" isOpen={deleting !== null} onOpenChange={open => { if (!open && !busy) setDeleting(null); }}
      footer={<><Button variant="outline" isDisabled={busy} onPress={() => setDeleting(null)}>Cancel</Button>
        <Button color="var(--error)" isPending={busy} onPress={() => { if (deleting) void run({ task: deleting, edit: { kind: 'delete' }, requestId: deletionRequest.current }); }}>Delete</Button></>}>
      Move “{deleting?.record.title}” to the bin? You can restore it.
      {failure && <InlineNotice tone="error" announcement="assertive" action={<Button variant="plain" onPress={failure.retry} isDisabled={busy}>Retry</Button>}>Couldn’t delete this task. Your saved data is kept.</InlineNotice>}
    </DialogOrSheet>
  </div>;
}
