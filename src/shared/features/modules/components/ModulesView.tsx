// Modules page content: the open Handbook's modules as cards, each with a cap in the module's colour holding its code and
// title, and its class count. Pressing a card opens the module's page. While timetable setup is incomplete it shows
// nothing, below the shell's setup warning.
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { countLabel } from '../../../text/countLabel';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import { moduleColours } from '../../timetable/timetableDraft';
import styles from './ModulesView.module.css';

type ModulesViewProps = { onCreateHandbook: () => void; onOpenModule: (moduleId: string) => void };

export function ModulesView({ onCreateHandbook, onOpenModule }: ModulesViewProps) {
  const timetable = useSavedTimetable();

  if (timetable.status === 'loading') return <p role="status">Loading your modules…</p>;
  if (timetable.status === 'failed') return <InlineNotice tone="error">Couldn’t open your modules on this device. Reload to try again.</InlineNotice>;
  if (!timetable.saved) return <div className={styles.prompt}>
    <InlineNotice tone="info">Create a Handbook to add your modules.</InlineNotice>
    <div><Button onPress={onCreateHandbook}>Create Handbook</Button></div>
  </div>;

  const { modules, slots } = timetable.saved;
  if (!modules.length) return null;
  return <ul className={styles.cards} aria-label="Modules">
    {modules.map(({ record }) => <li key={record.id}>
      <button type="button" className={styles.card} onClick={() => onOpenModule(record.id)}>
        <span className={styles.cap} style={{ background: `var(--module-${record.colour ?? moduleColours[0].id})` }}>
          <span className={styles.code}>{record.code ?? record.name}</span>
          {record.code && record.name && <span className={styles.title}>{record.name}</span>}
        </span>
        <span className={styles.count}>{countLabel(slots.filter(slot => slot.record.moduleId === record.id).length, 'class', 'classes')}</span>
      </button>
    </li>)}
  </ul>;
}
