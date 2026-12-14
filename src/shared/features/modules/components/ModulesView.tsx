// Modules page content: the open Handbook's modules as cards that open each module's page. While timetable
// setup is incomplete it shows nothing, below the shell's setup warning.
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import { ModuleCard } from './ModuleCard';
import styles from './ModulesView.module.css';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';

type ModulesViewProps = { onCreateHandbook: () => void; onOpenModule: (moduleId: string) => void };

export function ModulesView({ onCreateHandbook, onOpenModule }: ModulesViewProps) {
  const academicText = useAcademicTerminology();
  const timetable = useSavedTimetable();

  if (timetable.status === 'loading') return <p role="status">{academicText('Loading your modules…')}</p>;
  if (timetable.status === 'failed') return <InlineNotice tone="error">{academicText('Couldn’t open your modules on this device. Reload to try again.')}</InlineNotice>;
  if (!timetable.saved) return <div className={styles.prompt}>
    <InlineNotice tone="info">{academicText('Create a Handbook to add your modules.')}</InlineNotice>
    <div><Button onPress={onCreateHandbook}>Create Handbook</Button></div>
  </div>;

  const { modules, slots } = timetable.saved;
  if (!modules.length) return null;
  return <ul className={styles.cards} aria-label={academicText('Modules')}>
    {modules.map(({ record }) => <li key={record.id}>
      <ModuleCard module={record} classCount={slots.filter(slot => slot.record.moduleId === record.id).length} onPress={() => onOpenModule(record.id)} />
    </li>)}
  </ul>;
}
