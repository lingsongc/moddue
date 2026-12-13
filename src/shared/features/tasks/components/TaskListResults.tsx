// Status-tab results for a task list, with loading, retry and empty states and task row actions.
import { useEffect, useRef, useState } from 'react';
import { Tabs } from '../../../components/Tabs/Tabs';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TaskRow } from './TaskRow/TaskRow';
import { TaskActionNotices } from './TaskActionNotices';
import { TaskEditor, type TaskEditorState } from './TaskEditor';
import { TaskDetails } from './TaskDetails';
import { useNow } from '../../../time/useNow';
import { moduleLabel, type TaskTab } from '../taskList';
import { taskCategoryLabel } from '../domain/task';
import { restoreTaskDetailsFocus } from '../taskDetails';
import { useTaskActions } from '../useTaskActions';
import type { useTaskControls } from '../useTaskControls';
import styles from './TaskList.module.css';

type TaskListResultsProps = { controls: ReturnType<typeof useTaskControls>; presentation: Presentation; onEditingChange?(editor: TaskEditorState | null): void };
const statuses: { id: TaskTab; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'pending', label: 'Pending' }, { id: 'ongoing', label: 'Ongoing' }, { id: 'done', label: 'Completed' },
];

export function TaskListResults({ controls, presentation, onEditingChange }: TaskListResultsProps) {
  const now = useNow();
  const { query, data, tasks, tab, setTab, retry } = controls;
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const detailsTriggerId = useRef<string | null>(null);

  const focusTab = () => requestAnimationFrame(() => result.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus());
  const restoreDetailsFocus = () => requestAnimationFrame(() => {
    restoreTaskDetailsFocus(result.current, detailsTriggerId.current);
  });
  const actions = useTaskActions(({ kind }) => {
    if (kind === 'deleted') setDetailsId(null);
    if (kind === 'deleted' || (kind !== 'edit-opened' && !detailsId)) focusTab();
  });
  const { busy, editing, failure } = actions;
  // A refreshed filter can remove the row that had focus while details were closing.
  useEffect(() => {
    if (!detailsId && !editing && detailsTriggerId.current
      && document.activeElement === document.body) restoreDetailsFocus();
  }, [query, detailsId, editing]);
  const content = query.status === 'loading' ? <p role="status">Loading your tasks…</p>
    : query.status === 'failed' ? <InlineNotice tone="error" action={<Button variant="plain" onPress={retry}>Retry</Button>}>Couldn’t load your tasks on this device.</InlineNotice>
      : tasks.length === 0 ? <p role="status">{data.tasks.length ? 'No tasks match these filters.' : 'No tasks yet. Use Add task to create one.'}</p>
        : <ul className={styles.rows} aria-label="Tasks">
          {tasks.map(({ record }) => {
            const module = data.modules.find(module => module.id === record.moduleId);
            return <li key={record.id} data-task-id={record.id}><TaskRow title={record.title} moduleLabel={moduleLabel(module)} moduleColour={module?.colour ?? null}
              typeLabel={taskCategoryLabel(record.category)}
              status={record.status} deadline={record.deadline} now={now} onAction={action => { void actions.act(record.id, action); }}
              onOpen={() => { detailsTriggerId.current = record.id; actions.clearFailure(); setDetailsId(record.id); }} /></li>;
          })}
        </ul>;

  const editor = editing && <TaskEditor actions={actions} presentation={presentation} onEditingChange={onEditingChange} />;
  if (presentation === 'sheet' && editing) return editor;

  return <div ref={result} aria-busy={busy}>
    <TaskActionNotices actions={actions} className={styles.message} showFailure={!detailsId} />
    <Tabs aria-label="Task status" selectedKey={tab} onSelectionChange={key => setTab(String(key) as TaskTab)}
      items={statuses.map(status => ({ ...status, children: content }))} />
    {detailsId && !editing && <TaskDetails key={detailsId} taskId={detailsId} modules={data.modules} presentation={presentation}
      busy={busy} failure={failure} onClose={() => { setDetailsId(null); restoreDetailsFocus(); }}
      onAction={(task, action) => { void actions.act(task.record.id, action, task); }} />}
    {editor}
  </div>;
}
