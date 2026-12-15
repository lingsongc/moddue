// General's page: the tasks and events that belong to no module, laid out like a module's page without Edit or classes.
import { useEffect, useRef } from 'react';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { moduleColourValue } from '../../timetable/timetableDraft';
import { ModulePage, type ModulePageEntries } from './ModulePage';
import styles from './ModuleView.module.css';

export function GeneralView(entries: ModulePageEntries) {
  const academicText = useAcademicTerminology();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <ModulePage {...entries} moduleId={null} band={<header className={styles.band} style={{ background: moduleColourValue('slate') }}>
    <div className={styles.names}>
      <h1 ref={heading} tabIndex={-1}>General</h1>
      <p>{academicText('Anything without a module')}</p>
    </div>
  </header>} />;
}
