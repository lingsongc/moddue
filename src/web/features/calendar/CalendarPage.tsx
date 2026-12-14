// Web calendar page showing the shared month of saved tasks and events.
import { CalendarMonthView } from '../../../shared/features/calendar/components/CalendarMonthView';
import type { SavedEntry } from '../../../shared/features/entries/taskActions';
import { useWideWindow } from '../../../shared/shell/useWideWindow';

export function CalendarPage({ onEntrySaved }: { onEntrySaved(entry: SavedEntry): void }) {
  const wide = useWideWindow();
  return <CalendarMonthView narrow={!wide} onEntrySaved={onEntrySaved} presentation="dialog" />;
}
