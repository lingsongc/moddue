// General as a full-width button above the module cards, with how many of its tasks and events are unfinished.
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { moduleColourValue } from '../../timetable/timetableDraft';
import styles from './GeneralCard.module.css';

/** `unfinished` is null until the count is known. */
export function GeneralCard({ unfinished, onPress }: { unfinished: number | null; onPress(): void }) {
  const academicText = useAcademicTerminology();
  return <button type="button" className={styles.card} style={{ background: moduleColourValue('slate') }} onClick={onPress}>
    <span className={styles.name}>General</span>
    <span className={styles.description}>{academicText('Anything without a module')}</span>
    {unfinished !== null && <span className={styles.count}>{unfinished === 0 ? 'Nothing to do' : `${unfinished} to do`}</span>}
  </button>;
}
