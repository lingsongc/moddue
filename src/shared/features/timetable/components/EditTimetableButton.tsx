// Timetable page header action that opens the Manual timetable editor; its short "Edit" label fits beside the title on phones.
import { SquarePen } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';

export function EditTimetableButton({ className, onPress }: { className?: string; onPress: () => void }) {
  return <span className={className}><Button variant="tonal" icon={<SquarePen size={16} />} aria-label="Edit timetable" onPress={onPress}>Edit</Button></span>;
}
