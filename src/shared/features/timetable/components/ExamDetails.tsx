// An exam block's task details with the shared task actions, edit form and conflict review, opened from the weekly timetable.
import { EntryDetails } from '../../entries/components/EntryDetails';
import { ReviewChanges } from '../../entries/components/ReviewChanges';
import { TaskEditor, type TaskEditorState } from '../../entries/components/TaskEditor';
import { useTaskList } from '../../entries/useTaskList';
import { useTaskActions } from '../../entries/useTaskActions';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { useNow } from '../../../time/useNow';
import type { ModuleRecord } from '../../academic/domain/academicRecords';

type ExamDetailsProps = { taskId: string; presentation: Presentation; onClose(): void; onEditingChange?(editor: TaskEditorState | null): void };

const noModules: ModuleRecord[] = [];

export function ExamDetails({ taskId, presentation, onClose, onEditingChange }: ExamDetailsProps) {
  const now = useNow();
  const { query } = useTaskList();
  const modules = query.status === 'loaded' ? query.value.modules : noModules;
  const actions = useTaskActions(({ kind }) => { if (kind === 'deleted') onClose(); });
  const { busy, editing, reviewing, failure } = actions;
  const editor = editing && <TaskEditor actions={actions} presentation={presentation} onEditingChange={onEditingChange} />;
  if (presentation === 'sheet' && editing) return editor;
  return <>
    {!editing && !reviewing && <EntryDetails entry={{ kind: 'task', id: taskId }} modules={modules} presentation={presentation}
      busy={busy} failure={failure} onClose={onClose} onAction={(entry, action) => { void actions.act({ kind: 'task', id: taskId }, action, entry); }} />}
    {editor}
    {reviewing && <ReviewChanges actions={actions} entry={reviewing} modules={modules} now={now} presentation={presentation} />}
  </>;
}
