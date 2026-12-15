// App calendar page showing the shared month of saved tasks and events.
import type { RefObject } from 'react';
import type { CalendarDate } from '@internationalized/date';
import type { CalendarPlace } from '../../../shared/features/calendar/calendarLayout';
import { CalendarMonthView } from '../../../shared/features/calendar/components/CalendarMonthView';
import type { SavedEntry } from '../../../shared/features/entries/taskActions';
import type { TaskEditorState } from '../../../shared/features/entries/components/TaskEditor';
import { useWideWindow } from '../../../shared/shell/useWideWindow';

type CalendarPageProps = {
  swipeArea: RefObject<HTMLElement | null>;
  onEntrySaved(entry: SavedEntry): void;
  onEditingChange(editor: TaskEditorState | null): void;
  onAdd(date: CalendarDate): void;
  initialPlace?: CalendarPlace;
  onPlaceChange(place: CalendarPlace): void;
};

export function CalendarPage(props: CalendarPageProps) {
  const wide = useWideWindow();
  return <CalendarMonthView {...props} narrow={!wide} presentation="sheet" />;
}
