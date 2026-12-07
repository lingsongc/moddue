// Timetable page header action that opens the Manual timetable editor; its short "Edit" label fits beside the title on phones.
import { PenLine } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { Icon } from '../../../components/Icon';

export function EditTimetableButton({ className, onPress }: { className?: string; onPress: () => void }) {
  return <span className={className}><Button variant="tonal" icon={<Icon icon={PenLine} />} aria-label="Edit timetable" onPress={onPress}>Edit</Button></span>;
}
