// App calendar page showing the shared month of saved tasks and events.
import type { RefObject } from 'react';
import { CalendarMonthView } from '../../../shared/features/calendar/components/CalendarMonthView';
import type { SavedEntry } from '../../../shared/features/tasks/taskActions';
import type { TaskEditorState } from '../../../shared/features/tasks/components/TaskEditor';
import { useWideWindow } from '../../../shared/shell/useWideWindow';

type CalendarPageProps = {
  swipeArea: RefObject<HTMLElement | null>;
  onEntrySaved(entry: SavedEntry): void;
  onEditingChange(editor: TaskEditorState | null): void;
};

export function CalendarPage({ swipeArea, onEntrySaved, onEditingChange }: CalendarPageProps) {
  const wide = useWideWindow();
  return <CalendarMonthView narrow={!wide} swipeArea={swipeArea} onEntrySaved={onEntrySaved} presentation="sheet" onEditingChange={onEditingChange} />;
}
