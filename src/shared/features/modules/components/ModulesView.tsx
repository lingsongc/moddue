// Modules page content: General, then the open Handbook's modules, as cards that open their pages. While timetable setup is
// incomplete it shows only General, below the shell's setup warning.
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import { useNow } from '../../../time/useNow';
import { unfinishedCount } from '../../entries/taskList';
import { useTaskList } from '../../entries/useTaskList';
import { GeneralCard } from './GeneralCard';
import { ModuleCard } from './ModuleCard';
import styles from './ModulesView.module.css';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';

type ModulesViewProps = { onCreateHandbook: () => void; onOpenModule: (moduleId: string) => void; onOpenGeneral: () => void };

export function ModulesView({ onCreateHandbook, onOpenModule, onOpenGeneral }: ModulesViewProps) {
  const academicText = useAcademicTerminology();
  const timetable = useSavedTimetable();
  const { query } = useTaskList();
  const now = useNow();

  if (timetable.status === 'loading') return <p role="status">{academicText('Loading your modules…')}</p>;
  if (timetable.status === 'failed') return <InlineNotice tone="error">{academicText('Couldn’t open your modules on this device. Reload to try again.')}</InlineNotice>;

  const unfinished = query.status !== 'loaded' ? null : unfinishedCount({
    tasks: query.value.tasks.filter(task => task.record.moduleId === null), events: query.value.events.filter(event => event.record.moduleId === null),
  }, { now, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  const general = <GeneralCard unfinished={unfinished} onPress={onOpenGeneral} />;
  if (!timetable.saved) return <div className={styles.prompt}>
    <InlineNotice tone="info">{academicText('Create a Handbook to add your modules.')}</InlineNotice>
    <div><Button onPress={onCreateHandbook}>Create Handbook</Button></div>
    {general}
  </div>;

  const { modules, slots } = timetable.saved;
  return <div className={styles.modules}>
    {general}
    {modules.length > 0 && <ul className={styles.cards} aria-label={academicText('Modules')}>
      {modules.map(({ record }) => <li key={record.id}>
        <ModuleCard module={record} classCount={slots.filter(slot => slot.record.moduleId === record.id).length} onPress={() => onOpenModule(record.id)} />
      </li>)}
    </ul>}
  </div>;
}
