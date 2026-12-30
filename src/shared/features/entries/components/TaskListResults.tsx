// Status-tab results for the tasks and events list, with loading, retry and empty states and row actions.
import { useEffect, useRef, useState } from 'react';
import { Tabs } from '../../../components/Tabs/Tabs';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TaskRow } from '../../tasks/components/TaskRow/TaskRow';
import type { TaskAction } from '../../tasks/components/TaskActionMenu';
import { TaskActionNotices } from './TaskActionNotices';
import { TaskEditor, type TaskEditorState } from './TaskEditor';
import { ReviewChanges } from './ReviewChanges';
import { EntryDetails } from './EntryDetails';
import { EventRow } from '../../events/components/EventRow';
import { moduleLabel, type TaskTab } from '../taskList';
import { taskCategoryLabel } from '../../tasks/domain/task';
import { restoreTaskDetailsFocus } from '../../tasks/taskDetails';
import type { EntryRef } from '../taskActions';
import { useTaskActions } from '../useTaskActions';
import type { useTaskControls } from '../useTaskControls';
import styles from '../../tasks/components/TaskList.module.css';

type TaskListResultsProps = { controls: ReturnType<typeof useTaskControls>; presentation: Presentation; onEditingChange?(editor: TaskEditorState | null): void };
const taskTabs: { id: TaskTab; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'pending', label: 'Pending' }, { id: 'ongoing', label: 'Ongoing' }, { id: 'done', label: 'Done' },
];

export function TaskListResults({ controls, presentation, onEditingChange }: TaskListResultsProps) {
  const { query, data, entries, now, ongoing, tab, setTab, retry } = controls;
  const [details, setDetails] = useState<EntryRef | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const detailsTriggerId = useRef<string | null>(null);

  const focusTab = () => requestAnimationFrame(() => result.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus());
  const restoreDetailsFocus = () => requestAnimationFrame(() => {
    restoreTaskDetailsFocus(result.current, detailsTriggerId.current);
  });
  const actions = useTaskActions(({ kind, entry }) => {
    if (kind === 'deleted') setDetails(null);
    if (kind === 'review-opened') { detailsTriggerId.current = entry.id; return; }
    // After Restore, the toast returns focus to where it was.
    if (kind === 'deleted' || (kind !== 'edit-opened' && kind !== 'restored' && !details)) focusTab();
  });
  const { busy, editing, reviewing, failure } = actions;
  // A refreshed filter can remove the row that had focus while details were closing.
  useEffect(() => {
    if (!details && !editing && !reviewing && detailsTriggerId.current
      && document.activeElement === document.body) restoreDetailsFocus();
  }, [query, details, editing, reviewing]);
  const content = query.status === 'loading' ? <p role="status">Loading your tasks…</p>
    : query.status === 'failed' ? <InlineNotice tone="error" action={<Button variant="text" expandTouchTarget onPress={retry}>Retry</Button>}>Couldn’t load your tasks on this device.</InlineNotice>
      : entries.length === 0 ? <p role="status">{data.tasks.length || data.events.length ? 'No tasks or events match these filters.' : 'No tasks or events yet. Use Add to create one.'}</p>
        : <ul className={styles.rows} aria-label="Tasks and events">
          {entries.map(entry => {
            const { record } = entry, ref: EntryRef = { kind: entry.kind, id: record.id };
            const module = data.modules.find(module => module.id === record.moduleId);
            const row = { moduleLabel: moduleLabel(module), moduleColour: module?.colour ?? null, now, hasConflicts: Boolean(entry.conflicts),
              onAction: (action: TaskAction) => { void actions.act(ref, action); },
              onOpen: () => { detailsTriggerId.current = record.id; actions.clearFailure(); setDetails(ref); } };
            return <li key={`${entry.kind}:${record.id}`} data-task-id={record.id}>{entry.kind === 'event' ? <EventRow {...row} event={entry.record} />
              : <TaskRow {...row} title={record.title} typeLabel={taskCategoryLabel(entry.record.category)} status={entry.record.status} deadline={entry.record.deadline} start={entry.record.start} />}</li>;
          })}
        </ul>;

  const editor = editing && <TaskEditor actions={actions} presentation={presentation} onEditingChange={onEditingChange} />;
  if (presentation === 'sheet' && editing) return editor;

  return <div ref={result} aria-busy={busy}>
    <TaskActionNotices actions={actions} className={styles.message} showFailure={!details && !reviewing} />
    <Tabs aria-label="Task status" equalWidth selectedKey={tab} onSelectionChange={key => setTab(String(key) as TaskTab)}
      items={taskTabs.filter(status => ongoing || status.id !== 'ongoing').map(status => ({ ...status, children: content }))} />
    {details && !editing && !reviewing && <EntryDetails key={details.id} entry={details} modules={data.modules} presentation={presentation}
      busy={busy} failure={failure} onClose={() => { setDetails(null); restoreDetailsFocus(); }}
      onAction={(entry, action) => { void actions.act(details, action, entry); }} />}
    {editor}
    {reviewing && <ReviewChanges actions={actions} entry={reviewing} modules={data.modules} now={now} presentation={presentation} />}
  </div>;
}
