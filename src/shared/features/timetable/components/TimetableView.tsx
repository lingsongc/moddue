// Timetable page content: the weekly grid filled with sample classes until saved timetables exist.
import type { ModuleDraft, SessionDraft } from '../timetableDraft';
import { TimetableGrid } from './TimetableGrid/TimetableGrid';

const sampleModules: ModuleDraft[] = [
  { id: 'cs2040s', code: 'CS2040S', title: 'Data Structures and Algorithms', colour: 'sky' },
  { id: 'ma1521', code: 'MA1521', title: 'Calculus for Computing', colour: 'rose' },
  { id: 'cs2100', code: 'CS2100', title: 'Computer Organisation', colour: 'green' },
  { id: 'es2660', code: 'ES2660', title: 'Communicating in the Information Age', colour: 'ochre' },
];
const sampleSessions: SessionDraft[] = [
  sample('1', 'cs2040s', 'monday', '10:00', '12:00', 'Lecture', 'LT19'),
  sample('2', 'ma1521', 'monday', '14:00', '16:00', 'Lecture', 'LT27'),
  sample('3', 'cs2100', 'tuesday', '12:00', '14:00', 'Lecture', 'I3-AUD'),
  sample('4', 'cs2040s', 'tuesday', '15:00', '16:00', 'Tutorial', 'COM1-0208', 'T03'),
  sample('5', 'es2660', 'wednesday', '10:00', '12:00', 'Sectional', 'UTSRC-SR3', 'G07'),
  sample('6', 'ma1521', 'wednesday', '11:00', '12:00', 'Tutorial', 'S17-0405', 'T12'),
  sample('7', 'cs2100', 'thursday', '09:00', '10:00', 'Tutorial', 'COM1-0113'),
  sample('8', 'cs2040s', 'thursday', '13:00', '15:00', 'Lab', 'COM1-B110', 'B05'),
  sample('9', 'es2660', 'friday', '14:00', '16:00', 'Sectional', 'UTSRC-SR3', 'G07'),
];

export function TimetableView() {
  return <TimetableGrid modules={sampleModules} sessions={sampleSessions} />;
}

function sample(id: string, moduleId: string, day: string, start: string, end: string, type: string, location: string, group = ''): SessionDraft {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return { id, moduleId, day, start: minutes(start), end: minutes(end), location, type, group };
}
