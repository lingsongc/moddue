// Handbooks page content shared by both views: a card for each saved Handbook and its details, with Switch and Edit.
import { Fragment, useState } from 'react';
import { Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { StatusBadge } from '../../../components/StatusBadge/StatusBadge';
import { countLabel } from '../../../text/countLabel';
import { academicRepository } from '../../academic/data-access/academicStore';
import type { HandbookOverviews } from '../../academic/data-access/academicRepository';
import { useLocalQuery } from '../../../data/localQueries';
import { moduleLabel } from '../../timetable/timetableDraft';
import { recordToModule } from '../../timetable/timetableRecords';
import { formatRange, handbookContext, handbookDates, handbookSummary } from '../handbookDisplay';
import styles from './HandbooksView.module.css';
import { academicTerminology } from '../academicTerminology';

type HandbooksViewProps = { detailsAs: Presentation; onNewHandbook: () => void; onEdit: (handbookId: string) => void };
type Overview = HandbookOverviews['handbooks'][number];

const switchError = 'Couldn’t switch Handbooks on this device. Reload and try again.';

export function HandbooksView({ detailsAs, onNewHandbook, onEdit }: HandbooksViewProps) {
  const { query } = useLocalQuery(['handbooks'], academicRepository.handbookOverviews);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (query.status === 'loading') return <p role="status">Loading your Handbooks…</p>;
  if (query.status === 'failed') return <InlineNotice tone="error">Couldn’t open your Handbooks on this device. Reload to try again.</InlineNotice>;

  const loaded = query.value;
  const selected = loaded.handbooks.find(item => item.handbook.id === selectedId) ?? null;
  return <div className={styles.page}>
    <div><Button icon={<Plus size={16} />} onPress={onNewHandbook}>New Handbook</Button></div>
    <ul className={styles.cards} aria-label="Handbooks">
      {loaded.handbooks.map(item => {
        const { handbook, modules } = item;
        const academicText = academicTerminology(handbook.educationLevel);
        const current = handbook.id === loaded.currentId;
        const dates = formatRange(handbook.startDate, handbook.endDate);
        return <li key={handbook.id}>
          <button type="button" className={styles.card} onClick={() => setSelectedId(handbook.id)}>
            <span className={styles.cardTop}>
              <span className={styles.name}>{handbook.name}</span>
              {current && <span className={styles.badge}><StatusBadge tone="info">Current</StatusBadge></span>}
            </span>
            <span className={styles.meta}>{handbookContext(handbook)}</span>
            {dates && <span className={styles.meta}>{dates}</span>}
            <span className={styles.meta}>{countLabel(modules.length, academicText('module'), academicText('modules'))}</span>
          </button>
        </li>;
      })}
    </ul>
    <HandbookDetails selected={selected} current={selected?.handbook.id === loaded.currentId} presentation={detailsAs}
      onClose={() => setSelectedId(null)} onEdit={onEdit} />
  </div>;
}

function HandbookDetails({ selected, current, presentation, onClose, onEdit }: {
  selected: Overview | null;
  current: boolean;
  presentation: Presentation;
  onClose(): void;
  onEdit(handbookId: string): void;
}) {
  // The last Handbook shown stays rendered while the dialog or sheet animates closed.
  const [shown, setShown] = useState(selected);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState(false);
  if (selected && selected !== shown) {
    if (selected.handbook.id !== shown?.handbook.id) setError(false);
    setShown(selected);
  }
  if (!shown) return null;

  const { handbook, modules } = shown;
  const academicText = academicTerminology(handbook.educationLevel);
  const switchTo = async () => {
    setSwitching(true);
    setError(false);
    try {
      await academicRepository.switchHandbook(handbook.id);
      onClose();
    } catch {
      setError(true);
    } finally {
      setSwitching(false);
    }
  };
  const content = <div className={styles.details}>
    <p className={styles.summary}>{handbookSummary(handbook)}</p>
    <section className={styles.section} aria-labelledby={`${handbook.id}-dates`}>
      <h3 id={`${handbook.id}-dates`} className={styles.heading}>Dates</h3>
      <dl className={styles.facts}>
        {handbookDates(handbook).map(date => <Fragment key={date.label}><dt>{date.label}</dt><dd>{date.range}</dd></Fragment>)}
      </dl>
    </section>
    <section className={styles.section} aria-labelledby={`${handbook.id}-modules`}>
      <h3 id={`${handbook.id}-modules`} className={styles.heading}>{academicText('Modules')}</h3>
      <p className={styles.modules}>{modules.length ? modules.map(module => moduleLabel(recordToModule(module))).join(', ') : academicText('No modules yet')}</p>
    </section>
    {error && <InlineNotice tone="error" announcement="assertive">{switchError}</InlineNotice>}
  </div>;
  const edit = <span className={styles.editAction}><Button variant="plain" onPress={() => onEdit(handbook.id)}>Edit</Button></span>;
  const footer = current
    ? <>{edit}<Button onPress={onClose}>Close</Button></>
    : <>
      {edit}
      <Button variant="tonal" onPress={onClose}>Cancel</Button>
      <Button isPending={switching} onPress={() => void switchTo()}>Switch</Button>
    </>;
  const open = selected !== null;
  const openChange = (next: boolean) => { if (!next) onClose(); };

  return <DialogOrSheet presentation={presentation} isOpen={open} onOpenChange={openChange} title={handbook.name} footer={footer}>{content}</DialogOrSheet>;
}
