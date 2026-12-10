// App view More page: the shared Account page, with a tile for each feature that has no navigation slot.
import { Book, CalendarClock } from '@keyline-icons/react';
import { AccountPage } from '../../../shared/features/account/components/AccountPage';

type MorePageProps = { onOpenHandbooks: () => void; onOpenTimetable: () => void };

export function MorePage({ onOpenHandbooks, onOpenTimetable }: MorePageProps) {
  return <AccountPage presentation="sheet" features={[
    { id: 'handbooks', label: 'Handbooks', icon: Book, onPress: onOpenHandbooks },
    { id: 'timetable', label: 'Timetable', icon: CalendarClock, onPress: onOpenTimetable },
  ]} />;
}
