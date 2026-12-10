// Edit Handbook form shared by both views: corrects a saved Handbook's name, Handbook and teaching periods and special weeks
// with setup's fields and checks. Education level, school and academic period are shown but can't be changed. Save keeps
// edits made on other devices meanwhile; Cancel asks before discarding changes.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../../components/Button/Button';
import { ConfirmationDialog } from '../../../components/Dialog/Dialog';
import { TextField } from '../../../components/Fields/TextField';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { academicRepository } from '../../academic/data-access/academicStore';
import type { Editable } from '../../academic/data-access/academicRepository';
import type { HandbookRecord } from '../../academic/domain/academicRecords';
import { handbookNameError } from '../handbookName';
import { handbookSummary } from '../handbookDisplay';
import { schoolFor, specialWeekName, type SchoolId } from '../schools';
import { periodProblems, sortedWeeks, weekProblems, type PeriodProblems, type SetupDates, type WeekProblems } from '../setupDates';
import { PeriodFields, SpecialWeekFields } from './HandbookDateFields';
import styles from './HandbookEditForm.module.css';

type Loaded = { status: 'loading' } | { status: 'missing' } | { status: 'failed' } | { status: 'ready'; handbook: Editable<HandbookRecord> };

const saveError = 'Couldn’t save your changes on this device. They’re still here. Check available storage and try again.';

export function HandbookEditForm({ handbookId, onDone }: { handbookId: string | null; onDone: () => void }) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  useEffect(() => {
    if (!handbookId) { setLoaded({ status: 'missing' }); return; }
    let active = true;
    academicRepository.loadHandbook(handbookId).then(
      handbook => { if (active) setLoaded(handbook ? { status: 'ready', handbook } : { status: 'missing' }); },
      () => { if (active) setLoaded({ status: 'failed' }); },
    );
    return () => { active = false; };
  }, [handbookId]);

  if (loaded.status === 'loading') return <p role="status">Loading Handbook…</p>;
  if (loaded.status === 'ready') return <EditFields handbook={loaded.handbook} onDone={onDone} />;
  return <div className={styles.unavailable}>
    <InlineNotice tone="error">
      {loaded.status === 'missing' ? 'This Handbook isn’t available on this device.' : 'Couldn’t open this Handbook on this device. Reload to try again.'}
    </InlineNotice>
    <div><Button onPress={onDone}>Back to Handbooks</Button></div>
  </div>;
}

function EditFields({ handbook, onDone }: { handbook: Editable<HandbookRecord>; onDone: () => void }) {
  const { record } = handbook;
  const institutional = record.educationLevel === 'university' || record.educationLevel === 'polytechnic';
  const [name, setName] = useState(record.name);
  const [dates, setDates] = useState<SetupDates>(() => datesOf(record));
  const [periodErrors, setPeriodErrors] = useState<PeriodProblems>({});
  const [weekErrors, setWeekErrors] = useState<WeekProblems>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const opening = useRef(JSON.stringify([record.name, datesOf(record)]));
  const changed = JSON.stringify([name, dates]) !== opening.current;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const periods = periodProblems(dates);
    const weeks = Object.keys(periods).length ? {} : weekProblems(dates);
    setPeriodErrors(periods);
    setWeekErrors(weeks);
    if (Object.keys(periods).length || Object.keys(weeks).length) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      await academicRepository.updateHandbook({ ...handbook, record: {
        ...record, name: name.trim(), startDate: dates.handbook[0], endDate: dates.handbook[1],
        teachingPeriod: { start: dates.teaching[0], end: dates.teaching[1] },
        specialWeeks: sortedWeeks(dates.specialWeeks).map(({ kind, start, end }) => ({ kind, start, end })),
      } });
      onDone();
    } catch {
      setProblem(saveError);
      setSaving(false);
    }
  };

  return (
    <form ref={form} onSubmit={save} className={styles.form}>
      <div className={styles.context}>
        <p className={styles.summary}>{handbookSummary(record)}</p>
        <p className={styles.caption}>Education level, school and academic period can’t be changed.</p>
      </div>
      <TextField label="Handbook Name" value={name} onChange={setName} validate={handbookNameError} />
      <div className={styles.periods}>
        <PeriodFields title="Handbook Period" value={dates.handbook} error={periodErrors.handbook} onChange={value => {
          setDates(current => ({ ...current, handbook: value }));
          setPeriodErrors(current => ({ ...current, handbook: undefined }));
        }} />
        <PeriodFields title="Teaching Period" caption={institutional ? 'Week 1 to the end of finals' : 'Term 1 to the end of Term 4'}
          value={dates.teaching} error={periodErrors.teaching} onChange={value => {
            setDates(current => ({ ...current, teaching: value }));
            setPeriodErrors(current => ({ ...current, teaching: undefined }));
          }} />
      </div>
      {dates.specialWeeks.length > 0 && <section className={styles.specialWeeks} aria-labelledby="edit-special-weeks">
        <h3 id="edit-special-weeks">Special Weeks</h3>
        <SpecialWeekFields weeks={dates.specialWeeks} errors={weekErrors} onChange={(kind, range) => {
          setDates(current => ({ ...current, specialWeeks: current.specialWeeks.map(item => item.kind === kind ? { ...item, ...range } : item) }));
          setWeekErrors(current => ({ ...current, [kind]: undefined }));
        }} />
      </section>}
      {problem && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
      <footer className={styles.actions}>
        <Button type="button" variant="tonal" onPress={() => changed ? setConfirming(true) : onDone()}>Cancel</Button>
        <Button type="submit" isPending={saving}>Save</Button>
      </footer>
      <ConfirmationDialog isOpen={confirming} onOpenChange={setConfirming} title="Discard your changes?" confirmLabel="Discard"
        cancelLabel="Keep editing" isDestructive onConfirm={onDone}>
        Your changes to this Handbook won’t be saved.
      </ConfirmationDialog>
    </form>
  );
}

function datesOf(record: HandbookRecord): SetupDates {
  const school = schoolFor(record.educationLevel, (record.institution ?? 'others') as SchoolId);
  return {
    handbook: [record.startDate ?? '', record.endDate ?? ''],
    teaching: [record.teachingPeriod?.start ?? '', record.teachingPeriod?.end ?? ''],
    specialWeeks: record.specialWeeks.map(week => ({ ...week, label: specialWeekName(week.kind, school) })),
  };
}
