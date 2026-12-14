// One module as a button: a cap in the module's colour holding its code and title, then its class count.
import { countLabel } from '../../../text/countLabel';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { moduleColourValue } from '../../timetable/timetableDraft';
import styles from './ModuleCard.module.css';

export function ModuleCard({ module, classCount, onPress }: { module: ModuleRecord; classCount: number; onPress(): void }) {
  return <button type="button" className={styles.card} onClick={onPress}>
    <span className={styles.cap} style={{ background: moduleColourValue(module.colour) }}>
      <span className={styles.code}>{module.code ?? module.name}</span>
      {module.code && module.name && <span className={styles.title}>{module.name}</span>}
    </span>
    <span className={styles.count}>{countLabel(classCount, 'class', 'classes')}</span>
  </button>;
}
