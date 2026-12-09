// Handbook setup step forms shared by both views, with details and dates held in component state, starting from the given
// details. It reports whether the user has changed a draft that is not yet saved, and warns about another Handbook for the
// same period and how the dates meet the current Handbook. Leaving Handbook details prefills the dates from the calendar
// estimate when the details changed; leaving Special weeks checks the dates and confirms the Handbook: it is saved on this
// device and opened. Each view's page places the title bar and step markers around it.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { parseDate } from '@internationalized/date';
import { ChevronLeft, ChevronRight } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { DatePicker } from '../../../components/Fields/DatePicker';
import { DateRangePicker } from '../../../components/Fields/DateRangePicker';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { educationLevels, studyYearsFor, type EducationLevel } from '../educationLevels';
import type { SetupStart } from '../useSetupStart';
import type { SetupDraft } from '../setupDraft';
import { duplicateHandbook, handoverFrom, type Handover } from '../setupWarnings';
import { handbookNameError } from '../handbookName';
import { academicPeriodsFor, institutionFor, isInstitutionLevel, schoolFor, schools, specialWeekName, type AcademicPeriod, type SchoolId } from '../schools';
import { estimateCalendar } from '../calendarEstimate';
import { periodProblems, setupDatesFrom, sortedWeeks, weekProblems, type PeriodProblems, type SetupDates, type WeekProblems } from '../setupDates';
import { academicRepository } from '../../academic/data-access/academicStore';
import { setupSteps } from './SetupSteps';
import styles from './HandbookSetupForm.module.css';

const saveError = 'Couldn’t save the Handbook on this device. Your details are still here. Check available storage and try again.';

type HandbookSetupFormProps = {
  start: SetupStart;
  step: number;
  stickyActions?: boolean;
  onStepChange: (step: number) => void;
  onEnterTimetableManually: () => void;
  onSkipTimetable: () => void;
  onStartedChange?: (started: boolean) => void;
};

export function HandbookSetupForm({ start: { details: initial, draft, current, handbooks }, step, stickyActions = false, onStepChange, onEnterTimetableManually, onSkipTimetable, onStartedChange }: HandbookSetupFormProps) {
  const [level, setLevel] = useState<EducationLevel>(draft?.level ?? initial.level);
  const [year, setYear] = useState(draft?.year ?? String(initial.startingYear));
  const [study, setStudy] = useState(draft?.study ?? String(initial.studyYear));
  const [schoolId, setSchoolId] = useState<SchoolId>(draft?.schoolId ?? initial.schoolId);
  const [semester, setSemester] = useState<AcademicPeriod>(draft?.period ?? initial.period);
  const [customName, setCustomName] = useState<string | null>(draft?.customName ?? null);
  const institutional = isInstitutionLevel(level);
  const school = schoolFor(level, schoolId);
  const estimateInput = { level, school: schoolId, period: institutional ? semester : null, startingYear: Number(year) };
  const estimateKey = JSON.stringify(estimateInput);
  const estimatedDates = () => setupDatesFrom(estimateCalendar(estimateInput), kind => specialWeekName(kind, school));
  // Remembers which details the dates were estimated for, so going Back without changing them keeps the user's edits.
  const [dates, setDates] = useState<SetupDates & { key: string }>(() => draft?.dates ?? { key: estimateKey, ...estimatedDates() });
  const [periodErrors, setPeriodErrors] = useState<PeriodProblems>({});
  const [weekErrors, setWeekErrors] = useState<WeekProblems>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Fixed for this setup, so saving again after Back updates the same Handbook instead of creating another.
  const ids = useRef({ handbook: crypto.randomUUID(), timetable: crypto.randomUUID() });
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const schoolLabel = level === 'secondary' ? `Secondary ${study}` : `JC ${study}`;
  const periodOptions = academicPeriodsFor(school);
  const periodLabel = periodOptions.find(item => item.id === semester)?.label ?? '';
  const validYear = /^[1-9][0-9]{3}$/.test(year);
  const yearLabel = institutional && validYear ? `${year}/${String(Number(year) + 1).slice(-2)}` : year;
  const name = customName ?? (institutional ? `AY${yearLabel} · ${periodLabel}` : `${year} · ${schoolLabel}`);
  const studyOptions = Array.from({ length: studyYearsFor(level) }, (_, i) => ({
    id: String(i + 1),
    label: level === 'secondary' ? `Secondary ${i + 1}` : level === 'jc' ? `JC ${i + 1}` : `Year ${i + 1}`,
  }));
  const period = {
    id: ids.current.handbook, educationLevel: level, institution: institutional ? institutionFor(schoolId) : null,
    academicYear: yearLabel, academicPeriod: institutional ? semester : null,
  };
  const duplicate = duplicateHandbook(handbooks, period);
  const handover = handoverFrom(current, dates.handbook[0]);
  // A draft counts as started once anything differs from how setup opened, or when it was resumed, until the Handbook is
  // saved. A started draft is kept on this device a moment after each change; one changed back to how setup opened is removed.
  const snapshot = JSON.stringify([level, year, study, schoolId, semester, customName, dates.handbook, dates.teaching, dates.specialWeeks]);
  const openingSnapshot = useRef(snapshot);
  const started = !saved && (Boolean(draft) || snapshot !== openingSnapshot.current);
  const storedDraft = useRef(Boolean(draft));
  useEffect(() => onStartedChange?.(started), [started, onStartedChange]);
  useEffect(() => {
    if (saving || saved || step > 3) return;
    if (!started) {
      if (storedDraft.current) void academicRepository.clearSetupDraft().catch(() => undefined);
      storedDraft.current = false;
      return;
    }
    const keep: SetupDraft = { version: 1, step: step as SetupDraft['step'], level, schoolId, period: semester, study, year, customName, dates };
    const timer = setTimeout(() => {
      storedDraft.current = true;
      void academicRepository.saveSetupDraft(keep).catch(() => undefined);
    }, 300);
    return () => clearTimeout(timer);
  }, [started, snapshot, step, saving, saved]);
  const changeStep = (value: number) => {
    onStepChange(value);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  };
  const showProblems = () => requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  const next = async (event: FormEvent) => {
    event.preventDefault();
    if (step === 1 && dates.key !== estimateKey) {
      setDates({ key: estimateKey, ...estimatedDates() });
      setPeriodErrors({});
      setWeekErrors({});
    }
    if (step === 2) {
      const problems = periodProblems(dates);
      setPeriodErrors(problems);
      if (Object.keys(problems).length) return showProblems();
    }
    if (step === 3 && !await confirmHandbook()) return;
    changeStep(step + 1);
  };
  async function confirmHandbook(): Promise<boolean> {
    if (saving) return false;
    const problems = weekProblems(dates);
    setWeekErrors(problems);
    if (Object.keys(problems).length) {
      showProblems();
      return false;
    }
    setSaving(true);
    setProblem(null);
    try {
      await academicRepository.saveHandbook({
        ...period, name: name.trim(), studyYear: Number(study), programmeOrLevel: null,
        startDate: dates.handbook[0], endDate: dates.handbook[1],
        teachingPeriod: { start: dates.teaching[0], end: dates.teaching[1] },
        specialWeeks: sortedWeeks(dates.specialWeeks).map(({ kind, start, end }) => ({ kind, start, end })),
      }, ids.current.timetable);
      setSaved(true);
      return true;
    } catch {
      setProblem(saveError);
      return false;
    } finally {
      setSaving(false);
    }
  }
  const studyField = <Selector label={institutional ? 'Year of Study' : 'School Level'} options={studyOptions}
    selectedKey={study} onSelectionChange={value => setStudy(String(value))} />;
  const yearField = <TextField label="Academic Year (Starting)" value={year} onChange={setYear}
    inputMode="numeric" pattern="[1-9][0-9]{3}" validationBehavior="native"
    description={institutional && validYear ? yearLabel : undefined}
    errorMessage="Enter a four-digit starting year." />;
  // Keeps the chosen academic period when the school offers it.
  const chooseSchool = (schoolLevel: EducationLevel, next: SchoolId) => {
    setSchoolId(next);
    const options = academicPeriodsFor(schoolFor(schoolLevel, next));
    if (!options.some(option => option.id === semester)) setSemester(options[0].id);
  };
  const actionsClass = `${styles.actions}${stickyActions ? ` ${styles.sticky}` : ''}`;

  return step === 1 ? (
    <form onSubmit={next} className={`${styles.form} ${styles.details}`}>
      <div className={styles.sectionHeader}>
        <h2 ref={heading} tabIndex={-1}>{setupSteps[0]}</h2>
      </div>
      <Selector label="Education Level" options={educationLevels} selectedKey={level} onSelectionChange={value => {
        const next = value as EducationLevel;
        setLevel(next);
        setStudy('1');
        setCustomName(null);
        if (isInstitutionLevel(next) && next !== level) chooseSchool(next, schools[next][0].id);
      }} />
      {institutional ? <>
        <div className={styles.fieldPair}>
          <Selector label={level === 'polytechnic' ? 'Polytechnic' : 'University'} options={schools[level]} selectedKey={schoolId}
            onSelectionChange={value => chooseSchool(level, value as SchoolId)} />
          {studyField}
        </div>
        <div className={styles.fieldPair}>
          <Selector label="Academic Period" options={periodOptions}
            selectedKey={semester} onSelectionChange={value => setSemester(value as AcademicPeriod)} />
          {yearField}
        </div>
      </> : <div className={styles.fieldPair}>{studyField}{yearField}</div>}
      {duplicate && <InlineNotice tone="warning" announcement="polite">You already have a Handbook for this period: {duplicate.name}.</InlineNotice>}
      <div className={styles.nameSection}>
        <TextField label="Handbook Name" value={name} onChange={setCustomName} validate={handbookNameError} />
      </div>
      <footer className={`${styles.actions} ${styles.end}`}>
        <Button type="submit" icon={<ChevronRight size={16} />} iconPosition="right">Next</Button>
      </footer>
    </form>
  ) : (
    <form ref={form} onSubmit={next} className={styles.form}>
      <div className={styles.sectionHeader}>
        <h2 ref={heading} tabIndex={-1}>{setupSteps[step - 1]}</h2>
        <p>{name}</p>
      </div>
      {step < 4 && <InlineNotice tone="info">Dates are estimates.</InlineNotice>}
      {step === 2 && <>
        <PeriodFields title="Handbook Period" value={dates.handbook} error={periodErrors.handbook} onChange={handbook => {
          setDates(current => ({ ...current, handbook }));
          setPeriodErrors(current => ({ ...current, handbook: undefined }));
        }}>
          {handover && <InlineNotice tone={handover.kind === 'joins' ? 'info' : 'warning'}>{handoverMessage(handover)}</InlineNotice>}
        </PeriodFields>
        <PeriodFields title="Teaching Period" caption={institutional ? 'Week 1 to the end of finals' : 'Term 1 to the end of Term 4'}
          value={dates.teaching} error={periodErrors.teaching} onChange={teaching => {
            setDates(current => ({ ...current, teaching }));
            setPeriodErrors(current => ({ ...current, teaching: undefined }));
          }} />
      </>}
      {step === 3 && (
        <div className={styles.periodList}>
          {dates.specialWeeks.map((week, index) => (
            <section key={week.kind} className={styles.periodRow}>
              <div className={styles.periodLabel}>
                <span className={styles.periodIndex}>{String(index + 1).padStart(2, '0')}</span>
                <h3>{week.label}</h3>
              </div>
              <DateRangePicker label={week.label} isInvalid={Boolean(weekErrors[week.kind])} errorMessage={weekErrors[week.kind]}
                value={week.start && week.end ? { start: parseDate(week.start), end: parseDate(week.end) } : null}
                onChange={value => {
                  setDates(current => ({ ...current, specialWeeks: current.specialWeeks.map(item => item.kind === week.kind ? {
                    ...item, start: value?.start.toString() ?? '', end: value?.end.toString() ?? '',
                  } : item) }));
                  setWeekErrors(current => ({ ...current, [week.kind]: undefined }));
                }} />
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
        {step < 4 ? <Button type="submit" icon={<ChevronRight size={16} />} iconPosition="right" isPending={step === 3 ? saving : undefined}>Next</Button>
          : <Button type="button" variant="text" onPress={onSkipTimetable}>Skip for now</Button>}
      </footer>
    </form>
  );
}

// The error shows under Start while the start date is missing, and under End otherwise. Children show below the dates.
function PeriodFields({ title, caption, value, error, onChange, children }: {
  title: string;
  caption?: string;
  value: [string, string];
  error?: string;
  onChange: (value: [string, string]) => void;
  children?: ReactNode;
}) {
  const start = value[0] ? parseDate(value[0]) : null;
  const end = value[1] ? parseDate(value[1]) : null;
  const startError = error && !start ? error : undefined;
  const endError = error && start ? error : undefined;
  return (
    <section className={styles.rangeSection} role="group" aria-label={title}>
      <div className={styles.rangeHeading}>
        <h3>{title}</h3>
        {caption && <span className={styles.count}>{caption}</span>}
      </div>
      <div className={styles.datePair}>
        <DatePicker label="Start" value={start} isInvalid={Boolean(error)} errorMessage={startError}
          onChange={date => onChange([date?.toString() ?? '', value[1]])} />
        <DatePicker label="End" minValue={start ?? undefined} value={end} isInvalid={Boolean(error)} errorMessage={endError}
          onChange={date => onChange([value[0], date?.toString() ?? ''])} />
      </div>
      {children}
    </section>
  );
}

function handoverMessage({ kind, name, end, days }: Handover): string {
  const ends = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${end}T00:00:00Z`));
  const dayCount = `${days} ${days === 1 ? 'day' : 'days'}`;
  if (kind === 'joins') return `Starts the day after ${name} ends on ${ends}.`;
  if (kind === 'gap') return `Starts ${dayCount} after ${name} ends on ${ends}.`;
  return `Overlaps ${name} by ${dayCount}. It ends on ${ends}.`;
}
