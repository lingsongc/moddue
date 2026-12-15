// Web view Manual timetable page: the shared editor in the page's content column.
import { ManualTimetableEditor } from '../../../shared/features/timetable/components/ManualTimetableEditor';

export function ManualTimetablePage({ onCreateHandbook, openModuleId }: { onCreateHandbook: () => void; openModuleId?: string }) {
  return <ManualTimetableEditor onCreateHandbook={onCreateHandbook} openModuleId={openModuleId} />;
}
