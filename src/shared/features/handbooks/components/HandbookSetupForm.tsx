// Handbook setup step forms shared by both views, with editable sample details and periods held in component state.
// Leaving Special weeks confirms the Handbook: it is saved on this device and opened. Each view's page places the title bar
// and step markers around it.
import { useRef, useState, type FormEvent } from 'react';
import { parseDate } from '@internationalized/date';
import { ChevronLeft, ChevronRight } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { DatePicker } from '../../../components/Fields/DatePicker';
import { DateRangePicker } from '../../../components/Fields/DateRangePicker';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { educationLevels, type EducationLevel } from '../educationLevels';
import { handbookNameError } from '../handbookName';
import { academicRepository } from '../../academic/data-access/academicStore';
import type { HandbookRecord } from '../../academic/domain/academicRecords';
import { setupSteps } from './SetupSteps';
import styles from './HandbookSetupForm.module.css';

type Period = { id: string; label: string; start: string; end: string };
const semesters: { id: NonNullable<HandbookRecord['academicPeriod']>; label: string }[] = [
  { id: 'semester-1', label: 'Semester 1' },
  { id: 'semester-2', label: 'Semester 2' },
  { id: 'trimester-1', label: 'Trimester 1' },
  { id: 'trimester-2', label: 'Trimester 2' },
  { id: 'trimester-3', label: 'Trimester 3' },
];
const saveError = 'Couldn’t save the Handbook on this device. Your details are still here. Check available storage and try again.';
const samplePeriods: Period[] = [
  { id: 'orientation', label: 'Orientation · Week 0', start: '2026-08-03', end: '2026-08-09' },
  { id: 'recess', label: 'Recess', start: '2026-09-19', end: '2026-09-27' },
  { id: 'reading', label: 'Reading', start: '2026-11-14', end: '2026-11-20' },
  { id: 'exams', label: 'Finals', start: '2026-11-21', end: '2026-12-05' },
];

type HandbookSetupFormProps = {
  step: number;
  stickyActions?: boolean;
  onStepChange: (step: number) => void;
  onEnterTimetableManually: () => void;
};

export function HandbookSetupForm({ step, stickyActions = false, onStepChange, onEnterTimetableManually }: HandbookSetupFormProps) {
  const [level, setLevel] = useState<EducationLevel>('university');
  const [year, setYear] = useState('2026');
  const [study, setStudy] = useState('2');
  const [semester, setSemester] = useState<(typeof semesters)[number]['id']>('semester-1');
  const [customName, setCustomName] = useState<string | null>(null);
  const [periods, setPeriods] = useState(samplePeriods);
  const [handbook, setHandbook] = useState<[string, string]>(['2026-08-03', '2027-01-10']);
  const [term, setTerm] = useState<[string, string]>(['2026-08-03', '2026-12-05']);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Fixed for this setup, so saving again after Back updates the same Handbook instead of creating another.
  const ids = useRef({ handbook: crypto.randomUUID(), timetable: crypto.randomUUID() });
  const heading = useRef<HTMLHeadingElement>(null);
  const university = level === 'university';
  const schoolLabel = level === 'secondary' ? `Secondary ${study}` : `JC ${study}`;
  const periodLabel = semesters.find(item => item.id === semester)!.label;
  const validYear = /^[1-9][0-9]{3}$/.test(year);
  const yearLabel = university && validYear ? `${year}/${String(Number(year) + 1).slice(-2)}` : year;
  const name = customName ?? (university ? `AY${yearLabel} · ${periodLabel}` : `${year} · ${schoolLabel}`);
  const studyOptions = Array.from({ length: level === 'secondary' ? 5 : level === 'jc' ? 2 : 6 }, (_, i) => ({
    id: String(i + 1),
    label: level === 'secondary' ? `Secondary ${i + 1}` : level === 'jc' ? `JC ${i + 1}` : `Year ${i + 1}`,
  }));
  const changeStep = (value: number) => {
    onStepChange(value);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  };
  const next = async (event: FormEvent) => {
    event.preventDefault();
    if (step === 3 && !await confirmHandbook()) return;
    changeStep(step + 1);
  };
  async function confirmHandbook(): Promise<boolean> {
    if (saving) return false;
    if (!handbook[0] || !handbook[1]) {
      setProblem('Enter the Handbook period’s start and end dates.');
      return false;
    }
    setSaving(true);
    setProblem(null);
    try {
      await academicRepository.saveHandbook({
        id: ids.current.handbook, name: name.trim(), educationLevel: level, studyYear: Number(study),
        academicPeriod: university ? semester : null, academicYear: yearLabel, institution: null, programmeOrLevel: null,
        startDate: handbook[0], endDate: handbook[1],
      }, ids.current.timetable);
      return true;
    } catch {
      setProblem(saveError);
      return false;
    } finally {
      setSaving(false);
    }
  }
  const actionsClass = `${styles.actions}${stickyActions ? ` ${styles.sticky}` : ''}`;

  return step === 1 ? (
    <form onSubmit={next} className={`${styles.form} ${styles.details}`}>
      <div className={styles.sectionHeader}>
        <h2 ref={heading} tabIndex={-1}>{setupSteps[0]}</h2>
      </div>
      <Selector label="Education Level" options={educationLevels} selectedKey={level} onSelectionChange={value => {
        setLevel(value as EducationLevel);
        setStudy('1');
        setCustomName(null);
      }} />
      <div className={styles.fieldPair}>
        <Selector label={university ? 'Year of Study' : 'School Level'} options={studyOptions}
          selectedKey={study} onSelectionChange={value => setStudy(String(value))} />
        <TextField label="Academic Year (Starting)" value={year} onChange={setYear}
          inputMode="numeric" pattern="[1-9][0-9]{3}" validationBehavior="native"
          description={university && validYear ? yearLabel : undefined}
          errorMessage="Enter a four-digit starting year." />
      </div>
      {university && <Selector label="Academic Period" options={semesters}
        selectedKey={semester} onSelectionChange={value => setSemester(value as typeof semester)} />}
      <div className={styles.nameSection}>
        <TextField label="Handbook Name" value={name} onChange={setCustomName} validate={handbookNameError} />
      </div>
      <footer className={`${styles.actions} ${styles.end}`}>
        <Button type="submit" icon={<ChevronRight size={16} />} iconPosition="right">Next</Button>
      </footer>
    </form>
  ) : (
    <form onSubmit={next} className={styles.form}>
      <div className={styles.sectionHeader}>
        <h2 ref={heading} tabIndex={-1}>{setupSteps[step - 1]}</h2>
        <p>{name}</p>
      </div>
      {step < 4 && <InlineNotice tone="info">
        Dates are estimates. {step === 2 ? 'The teaching period isn’t saved yet.' : 'Special weeks aren’t saved yet.'}
      </InlineNotice>}
      {step === 2 && <>
        <PeriodFields title="Handbook period" value={handbook} onChange={setHandbook} />
        <PeriodFields title="Teaching period" caption="Week 0–Finals Week 2" value={term} onChange={setTerm} />
      </>}
      {step === 3 && (
        <div className={styles.periodList}>
          {periods.map((period, index) => (
            <section key={period.id} className={styles.periodRow}>
              <div className={styles.periodLabel}>
                <span className={styles.periodIndex}>{String(index + 1).padStart(2, '0')}</span>
                <h3>{period.label}</h3>
              </div>
              <DateRangePicker label={period.label}
                value={period.start && period.end ? { start: parseDate(period.start), end: parseDate(period.end) } : null}
                onChange={value => setPeriods(current => current.map(item => item.id === period.id ? {
                  ...item, start: value?.start.toString() ?? '', end: value?.end.toString() ?? '',
                } : item))} />
            </section>
          ))}
        </div>
      )}
      {step === 4 && <div className={styles.timetableOptions}>
        <Button type="button" onPress={onEnterTimetableManually}>Enter manually</Button>
      </div>}
      {step === 3 && problem && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
      <footer className={actionsClass}>
        <Button type="button" variant="tonal" icon={<ChevronLeft size={16} />}
          onPress={() => changeStep(step - 1)}>Back</Button>
        {step < 4 && <Button type="submit" icon={<ChevronRight size={16} />} iconPosition="right" isPending={step === 3 ? saving : undefined}>Next</Button>}
      </footer>
    </form>
  );
}

function PeriodFields({ title, caption, value, onChange }: {
  title: string;
  caption?: string;
  value: [string, string];
  onChange: (value: [string, string]) => void;
}) {
  const start = value[0] ? parseDate(value[0]) : null;
  const end = value[1] ? parseDate(value[1]) : null;
  return (
    <section className={styles.rangeSection} role="group" aria-label={title}>
      <div className={styles.rangeHeading}>
        <h3>{title}</h3>
        {caption && <span className={styles.count}>{caption}</span>}
      </div>
      <div className={styles.datePair}>
        <DatePicker label="Start" value={start} onChange={date => onChange([date?.toString() ?? '', value[1]])} />
        <DatePicker label="End" minValue={start ?? undefined} value={end}
          onChange={date => onChange([value[0], date?.toString() ?? ''])} />
      </div>
    </section>
  );
}
