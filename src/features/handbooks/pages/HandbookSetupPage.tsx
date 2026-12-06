// Handbook setup screens with editable sample details and periods held in page state.
import { useRef, useState, type FormEvent } from 'react';
import { parseDate } from '@internationalized/date';
import { ChevronLeft, ChevronRight, Check } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { DatePicker } from '../../../components/Fields/DatePicker';
import { DateRangePicker } from '../../../components/Fields/DateRangePicker';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { Icon } from '../../../components/Icon';
import styles from './HandbookSetupPage.module.css';

type Level = 'secondary' | 'jc' | 'university';
type Period = { id: string; label: string; start: string; end: string };
const levels = [
  { id: 'secondary', label: 'Secondary school' },
  { id: 'jc', label: 'Junior college' },
  { id: 'university', label: 'University' },
];
const semesters = [
  { id: '1', label: 'Semester 1' },
  { id: '2', label: 'Semester 2' },
  { id: '3', label: 'Trimester 1' },
  { id: '4', label: 'Trimester 2' },
  { id: '5', label: 'Trimester 3' },
];
const samplePeriods: Period[] = [
  { id: 'orientation', label: 'Orientation · Week 0', start: '2026-08-03', end: '2026-08-09' },
  { id: 'recess', label: 'Recess', start: '2026-09-19', end: '2026-09-27' },
  { id: 'reading', label: 'Reading', start: '2026-11-14', end: '2026-11-20' },
  { id: 'exams', label: 'Finals', start: '2026-11-21', end: '2026-12-05' },
];

export function HandbookSetupPage() {
  const [step, setStep] = useState(1);
  const [level, setLevel] = useState<Level>('university');
  const [year, setYear] = useState('2026');
  const [study, setStudy] = useState('2');
  const [semester, setSemester] = useState('1');
  const [customName, setCustomName] = useState<string | null>(null);
  const [periods, setPeriods] = useState(samplePeriods);
  const [handbook, setHandbook] = useState<[string, string]>(['2026-08-03', '2027-01-10']);
  const [term, setTerm] = useState<[string, string]>(['2026-08-03', '2026-12-05']);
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
    setStep(value);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  };
  const next = (event: FormEvent) => {
    event.preventDefault();
    changeStep(step + 1);
  };
  const progress = (mobile = false) => (
    <ol className={`${styles.steps}${mobile ? ` ${styles['mobile-steps']}` : ''}`} aria-label="Setup progress">
      {['Handbook details', 'Confirm periods', 'Special weeks', 'Set up timetable'].map((label, index) => (
        <li key={label} aria-label={label} aria-current={step === index + 1 ? 'step' : undefined}
          data-active={step === index + 1} data-done={step > index + 1}>
          <span className={styles['step-number']}>
            {step > index + 1 ? <Icon icon={Check} /> : String(index + 1).padStart(2, '0')}
          </span>
          <span className={styles['step-label']}>{label}</span>
        </li>
      ))}
    </ol>
  );

  return (
    <div className={styles.onboarding}>
      <div className={styles.workspace}>
        <aside className={styles.intro}>
          <h1>Create Handbook</h1>
          {progress()}
        </aside>
        <div className={styles.content}>
          {progress(true)}
          {step === 1 ? (
            <form onSubmit={next} className={styles['details-form']}>
              <div className={styles['section-header']}>
                <h2 ref={heading} tabIndex={-1}>Handbook details</h2>
              </div>
              <Selector label="Education Level" options={levels} selectedKey={level} onSelectionChange={value => {
                setLevel(value as Level);
                setStudy('1');
                setCustomName(null);
              }} />
              <div className={styles['field-pair']}>
                <Selector label={university ? 'Year of Study' : 'School Level'} options={studyOptions}
                  selectedKey={study} onSelectionChange={value => setStudy(String(value))} />
                <TextField label="Academic Year (Starting)" value={year} onChange={setYear}
                  inputMode="numeric" pattern="[1-9][0-9]{3}" validationBehavior="native"
                  description={university && validYear ? yearLabel : undefined}
                  errorMessage="Enter a four-digit starting year." />
              </div>
              {university && <Selector label="Academic Period" options={semesters}
                selectedKey={semester} onSelectionChange={value => setSemester(String(value))} />}
              <div className={styles['name-section']}>
                <TextField label="Handbook Name" value={name} onChange={setCustomName} />
              </div>
              <footer className={styles.actions}>
                <Button type="submit" icon={<Icon icon={ChevronRight} />} iconPosition="right">Next</Button>
              </footer>
            </form>
          ) : (
            <form onSubmit={next} className={styles['periods-form']}>
              <div className={styles['section-header']}>
                <h2 ref={heading} tabIndex={-1}>
                  {step === 2 ? 'Confirm periods' : step === 3 ? 'Special weeks' : 'Timetable setup'}
                </h2>
                <p>{name}</p>
              </div>
              {step < 4 && <InlineNotice tone="info">Dates are estimates.</InlineNotice>}
              {step === 2 && <>
                <PeriodFields title="Handbook period" value={handbook} onChange={setHandbook} />
                <PeriodFields title="Teaching period" caption="Week 0–Finals Week 2" value={term} onChange={setTerm} />
              </>}
              {step === 3 && (
                <div className={styles['period-list']}>
                  {periods.map((period, index) => (
                    <section key={period.id} className={styles['period-row']}>
                      <div className={styles['period-label']}>
                        <span className={styles['period-index']}>{String(index + 1).padStart(2, '0')}</span>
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
              <footer className={styles.actions}>
                <Button type="button" variant="tonal" icon={<Icon icon={ChevronLeft} />}
                  onPress={() => changeStep(step - 1)}>Back</Button>
                {step < 4 && <Button type="submit" icon={<Icon icon={ChevronRight} />} iconPosition="right">Next</Button>}
              </footer>
            </form>
          )}
        </div>
      </div>
    </div>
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
    <section className={styles['range-section']} role="group" aria-label={title}>
      <div className={styles['range-heading']}>
        <h3>{title}</h3>
        {caption && <span className={styles.count}>{caption}</span>}
      </div>
      <div className={styles['handbook-date-pair']}>
        <DatePicker label="Start" value={start} onChange={date => onChange([date?.toString() ?? '', value[1]])} />
        <DatePicker label="End" minValue={start ?? undefined} value={end}
          onChange={date => onChange([value[0], date?.toString() ?? ''])} />
      </div>
    </section>
  );
}
