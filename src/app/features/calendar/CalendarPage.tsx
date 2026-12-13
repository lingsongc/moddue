// App calendar page showing the shared month of saved task deadlines.
import type { RefObject } from 'react';
import { CalendarMonthView } from '../../../shared/features/calendar/components/CalendarMonthView';
import type { TaskRecord } from '../../../shared/features/tasks/domain/task';
import type { TaskEditorState } from '../../../shared/features/tasks/components/TaskEditor';
import { useWideWindow } from '../../../shared/shell/useWideWindow';

type CalendarPageProps = {
  swipeArea: RefObject<HTMLElement | null>;
  onTaskSaved(task: TaskRecord): void;
  onEditingChange(editor: TaskEditorState | null): void;
};

export function CalendarPage({ swipeArea, onTaskSaved, onEditingChange }: CalendarPageProps) {
  const wide = useWideWindow();
  return <CalendarMonthView narrow={!wide} swipeArea={swipeArea} onTaskSaved={onTaskSaved} presentation="sheet" onEditingChange={onEditingChange} />;
}
