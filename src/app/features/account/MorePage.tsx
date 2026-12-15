// App view More page: the shared Account page, with a tile for each feature that has no navigation slot.
import { Book, CalendarClock, CircleCheck, LibraryBig } from '@keyline-icons/react';
import { AccountPage } from '../../../shared/features/account/components/AccountPage';
import { useAcademicTerminology } from '../../../shared/features/handbooks/academicTerminology';

type MorePageProps = { onOpenTasks: () => void; onOpenHandbooks: () => void; onOpenTimetable: () => void; onOpenModules: () => void };

export function MorePage({ onOpenTasks, onOpenHandbooks, onOpenTimetable, onOpenModules }: MorePageProps) {
  const academicText = useAcademicTerminology();
  return <AccountPage presentation="sheet" features={[
    { id: 'handbooks', label: 'Handbooks', icon: Book, onPress: onOpenHandbooks },
    { id: 'timetable', label: 'Timetable', icon: CalendarClock, onPress: onOpenTimetable },
    { id: 'tasks', label: 'Tasks', icon: CircleCheck, onPress: onOpenTasks },
    { id: 'modules', label: academicText('Modules'), icon: LibraryBig, onPress: onOpenModules },
  ]} />;
}
