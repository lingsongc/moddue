// Handbooks page content shared by both views: a New Handbook button and a card for each saved Handbook, latest first,
// refreshed whenever academic records change. Pressing a card opens its details in a dialog (web) or bottom sheet (app),
// where Switch opens that Handbook on this device; the open Handbook's details offer only Close.
import { Fragment, useEffect, useState } from 'react';
import { Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { BottomSheet } from '../../../components/BottomSheet/BottomSheet';
import { Dialog } from '../../../components/Dialog/Dialog';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { StatusBadge } from '../../../components/StatusBadge/StatusBadge';
import { academicRepository } from '../../academic/data-access/academicStore';
import type { HandbookOverviews } from '../../academic/data-access/academicRepository';
import { moduleLabel } from '../../timetable/timetableDraft';
import { recordToModule } from '../../timetable/timetableRecords';
import { formatRange, handbookContext, handbookDates, handbookSummary } from '../handbookDisplay';
import styles from './HandbooksView.module.css';

type HandbooksViewProps = { detailsAs: 'dialog' | 'sheet'; onNewHandbook: () => void };
type Loaded = { status: 'loading' } | { status: 'failed' } | ({ status: 'ready' } & HandbookOverviews);
type Overview = HandbookOverviews['handbooks'][number];

const switchError = 'Couldn’t switch Handbooks on this device. Reload and try again.';

export function HandbooksView({ detailsAs, onNewHandbook }: HandbooksViewProps) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => academicRepository.handbookOverviews().then(
      overviews => { if (active) setLoaded({ status: 'ready', ...overviews }); },
      () => { if (active) setLoaded({ status: 'failed' }); },
    );
    void load();
    const unsubscribe = academicRepository.subscribe(load);
    return () => { active = false; unsubscribe(); };
  }, []);

  if (loaded.status === 'loading') return <p role="status">Loading your Handbooks…</p>;
  if (loaded.status === 'failed') return <InlineNotice tone="error">Couldn’t open your Handbooks on this device. Reload to try again.</InlineNotice>;

  const selected = loaded.handbooks.find(item => item.handbook.id === selectedId) ?? null;
  return <div className={styles.page}>
    <div><Button icon={<Plus size={16} />} onPress={onNewHandbook}>New Handbook</Button></div>
    <ul className={styles.cards} aria-label="Handbooks">
      {loaded.handbooks.map(item => {
        const { handbook, modules } = item;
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
            <span className={styles.meta}>{modules.length === 1 ? '1 module' : `${modules.length} modules`}</span>
          </button>
        </li>;
      })}
    </ul>
    <HandbookDetails selected={selected} current={selected?.handbook.id === loaded.currentId} presentation={detailsAs}
      onClose={() => setSelectedId(null)} />
  </div>;
}

function HandbookDetails({ selected, current, presentation, onClose }: {
  selected: Overview | null;
  current: boolean;
  presentation: 'dialog' | 'sheet';
  onClose(): void;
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
      <h3 id={`${handbook.id}-modules`} className={styles.heading}>Modules</h3>
      <p className={styles.modules}>{modules.length ? modules.map(module => moduleLabel(recordToModule(module))).join(', ') : 'No modules yet'}</p>
    </section>
    {error && <InlineNotice tone="error" announcement="assertive">{switchError}</InlineNotice>}
  </div>;
  const footer = current
    ? <Button onPress={onClose}>Close</Button>
    : <>
      <Button variant="tonal" onPress={onClose}>Cancel</Button>
      <Button isPending={switching} onPress={() => void switchTo()}>Switch</Button>
    </>;
  const open = selected !== null;
  const openChange = (next: boolean) => { if (!next) onClose(); };

  return presentation === 'dialog'
    ? <Dialog isOpen={open} onOpenChange={openChange} title={handbook.name} footer={footer}>{content}</Dialog>
    : <BottomSheet isOpen={open} onOpenChange={openChange} title={handbook.name} footer={footer}>{content}</BottomSheet>;
}
