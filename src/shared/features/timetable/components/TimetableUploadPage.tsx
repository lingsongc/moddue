// The timetable upload page, opened from the setup warning or the Timetable page's Edit: the setup step's upload and NUSMods
// link panel, with Enter manually leading on to the Manual timetable editor.
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { UploadTimetablePanel } from './UploadTimetablePanel';

type TimetableUploadPageProps = {
  // Where and how this view reads a timetable image.
  upload: { serviceUrl: string; presentation: Presentation; canDrop: boolean };
  onDone: () => void;
  onEnterManually: () => void;
  onCreateHandbook: () => void;
};

export function TimetableUploadPage({ upload, onDone, onEnterManually, onCreateHandbook }: TimetableUploadPageProps) {
  return <UploadTimetablePanel {...upload} onContinue={onDone} onEditManually={onEnterManually} onEnterManually={onEnterManually} onCreateHandbook={onCreateHandbook} />;
}
