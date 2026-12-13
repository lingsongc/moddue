// App calendar page showing the shared month of saved task deadlines.
import { CalendarMonthView } from '../../../shared/features/calendar/components/CalendarMonthView';
import type { TaskRecord } from '../../../shared/features/tasks/domain/task';
import type { TaskEditorState } from '../../../shared/features/tasks/components/TaskListResults';
import { useWideWindow } from '../../../shared/shell/useWideWindow';

export function CalendarPage({ onTaskSaved, onEditingChange }: { onTaskSaved(task: TaskRecord): void; onEditingChange(editor: TaskEditorState | null): void }) {
  const wide = useWideWindow();
  return <CalendarMonthView narrow={!wide} swipeNavigation onTaskSaved={onTaskSaved} presentation="sheet" onEditingChange={onEditingChange} />;
}
