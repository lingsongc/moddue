// Web calendar page showing the shared month of saved task deadlines.
import { CalendarMonthView } from '../../../shared/features/calendar/components/CalendarMonthView';
import type { TaskRecord } from '../../../shared/features/tasks/domain/task';
import { useWideWindow } from '../../../shared/shell/useWideWindow';

export function CalendarPage({ onTaskSaved }: { onTaskSaved(task: TaskRecord): void }) {
  const wide = useWideWindow();
  return <CalendarMonthView narrow={!wide} onTaskSaved={onTaskSaved} presentation="dialog" />;
}
