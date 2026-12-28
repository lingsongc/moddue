// One Handbook as a button: its name, school and year, timeline and first modules.
import type { CSSProperties } from 'react';
import type { CalendarDate } from '@internationalized/date';
import { VisuallyHidden } from 'react-aria-components';
import { StatusBadge } from '../../../components/StatusBadge/StatusBadge';
import { countLabel } from '../../../text/countLabel';
import type { HandbookRecord, ModuleRecord } from '../../academic/domain/academicRecords';
import { moduleLabel } from '../../timetable/timetableDraft';
import { recordToModule } from '../../timetable/timetableRecords';
import { academicTerminology } from '../academicTerminology';
import { handbookContext } from '../handbookDisplay';
import { HandbookTimeline } from './HandbookTimeline';
import styles from './HandbookCard.module.css';

type HandbookCardProps = { handbook: HandbookRecord; modules: ModuleRecord[]; current: boolean; today: CalendarDate; onPress(): void };

const shownModules = 3;

export function HandbookCard({ handbook, modules, current, today, onPress }: HandbookCardProps) {
  const academicText = academicTerminology(handbook.educationLevel);
  return <button type="button" className={styles.card} onClick={onPress}>
    <span className={styles.intro}>
      <span className={styles.cardTop}>
        <span className={styles.name}>{handbook.name}</span>
        {current && <span className={styles.badge}><StatusBadge tone="info">Current</StatusBadge></span>}
      </span>
      <span className={styles.meta}>{handbookContext(handbook)}</span>
    </span>
    <HandbookTimeline handbook={handbook} today={today} />
    {modules.length === 0 ? <span className={styles.meta}>{academicText('No modules yet')}</span> : <span className={styles.chips}>
      <VisuallyHidden elementType="span">{countLabel(modules.length, academicText('module'), academicText('modules'))}: </VisuallyHidden>
      {modules.slice(0, shownModules).map(record => {
        const module = recordToModule(record);
        return <span key={module.id} className={styles.chip} style={{ '--module-colour': module.colour ? `var(--module-${module.colour})` : undefined } as CSSProperties}>{moduleLabel(module)}</span>;
      })}
      {modules.length > shownModules && <span className={styles.meta}>+{modules.length - shownModules}</span>}
    </span>}
  </button>;
}
