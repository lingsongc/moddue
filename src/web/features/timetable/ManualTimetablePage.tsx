// Web view Manual timetable page: the shared editor at a readable width.
import { ManualTimetableEditor } from '../../../shared/features/timetable/components/ManualTimetableEditor';
import styles from './ManualTimetablePage.module.css';

export function ManualTimetablePage() {
  return <div className={styles.page}><ManualTimetableEditor /></div>;
}
