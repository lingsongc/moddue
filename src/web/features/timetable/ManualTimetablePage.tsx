// Web view Manual timetable page: the shared editor in the page's content column.
import { ManualTimetableEditor } from '../../../shared/features/timetable/components/ManualTimetableEditor';

export function ManualTimetablePage({ onCreateHandbook, onUploadOrImport, openModuleId }: { onCreateHandbook: () => void; onUploadOrImport: () => void; openModuleId?: string }) {
  return <ManualTimetableEditor onCreateHandbook={onCreateHandbook} onUploadOrImport={onUploadOrImport} openModuleId={openModuleId} />;
}
