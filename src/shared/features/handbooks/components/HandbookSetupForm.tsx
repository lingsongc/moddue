// Handbook setup step forms shared by both views: details, dates and special weeks, then saving the Handbook. Each view's
// page places the title bar and step markers around it.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { TextField } from '../../../components/Fields/TextField';
import { formatShortMonth } from '../../../time/shortMonths';
import { Selector } from '../../../components/Fields/Selector';
import { FieldPair } from '../../../components/Fields/FieldPair';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { educationLevels, studyYearLabel, studyYearsFor, type EducationLevel } from '../educationLevels';
import type { SetupStart } from '../useSetupPage';
import type { SetupDraft } from '../setupDraft';
import { duplicateHandbook, handoverFrom, type Handover } from '../setupWarnings';
import { handbookNameError } from '../handbookName';
import { academicPeriodsFor, institutionFor, isInstitutionLevel, schoolFor, schools, specialWeekName, type AcademicPeriod, type SchoolId } from '../schools';
import { estimateCalendar, type CalendarAnchors } from '../calendarEstimate';
import { nusmodsAnchors } from '../nusmodsCalendar';
import { periodProblems, setupDatesFrom, sortedWeeks, weekProblems, type PeriodProblems, type SetupDates, type WeekProblems } from '../setupDates';
import { academicRepository } from '../../academic/data-access/academicStore';
import { UploadTimetablePanel } from '../../timetable/components/UploadTimetablePanel';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { PeriodFields, SpecialWeekFields } from './HandbookDateFields';
import { setupSteps } from './SetupSteps';
import styles from './HandbookSetupForm.module.css';

const saveError = 'Couldn’t save the Handbook on this device. Your details are still here. Check available storage and try again.';

type HandbookSetupFormProps = {
  start: SetupStart;
  step: number;
  stickyActions?: boolean;
  onStepChange: (step: number) => void;
  onEnterTimetableManually: () => void;
  // How this view reads a timetable image: the parsing service's address, how its result is shown and whether images can be dropped.
  timetableUpload: { serviceUrl: string; presentation: Presentation; canDrop: boolean };
  onSkipTimetable: () => void;
  onStartedChange?: (started: boolean) => void;
};

export function HandbookSetupForm({ start: { details: initial, draft, current, handbooks }, step, stickyActions = false, onStepChange, onEnterTimetableManually, timetableUpload, onSkipTimetable, onStartedChange }: HandbookSetupFormProps) {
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
  const estimatedDates = (anchors?: CalendarAnchors | null) => setupDatesFrom(estimateCalendar(estimateInput, anchors ?? {}), kind => specialWeekName(kind, school));
  // Remembers which details the dates were estimated for, so going Back without changing them keeps the user's edits.
  const [dates, setDates] = useState<SetupDates & { key: string }>(() => draft?.dates ?? { key: estimateKey, ...estimatedDates() });
  // The details NUSMods was last asked about, so dates are looked up once per set of details and never replaced afterwards.
  const lookedUp = useRef(draft ? estimateKey : '');
  const [looking, setLooking] = useState(false);
  const [periodErrors, setPeriodErrors] = useState<PeriodProblems>({});
  const [weekErrors, setWeekErrors] = useState<WeekProblems>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Fixed for this setup, so saving again after Back updates the same Handbook instead of creating another.
  const ids = useRef({ handbook: crypto.randomUUID(), timetable: crypto.randomUUID() });
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const schoolLabel = studyYearLabel(level, study);
  const periodOptions = academicPeriodsFor(school);
  const periodLabel = periodOptions.find(item => item.id === semester)?.label ?? '';
  const validYear = /^[1-9][0-9]{3}$/.test(year);
  const yearLabel = institutional && validYear ? `${year}/${String(Number(year) + 1).slice(-2)}` : year;
  const name = customName ?? (institutional ? `AY${yearLabel} · ${periodLabel}` : `${year} · ${schoolLabel}`);
  const studyOptions = Array.from({ length: studyYearsFor(level) }, (_, i) => ({
    id: String(i + 1),
    label: studyYearLabel(level, i + 1),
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
    if (step === 1 && lookedUp.current !== estimateKey) {
      setLooking(true);
      const anchors = await nusmodsAnchors(estimateInput);
      setLooking(false);
      lookedUp.current = estimateKey;
      setDates({ key: estimateKey, ...estimatedDates(anchors) });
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
        <FieldPair kind="compact">
          <Selector label={level === 'polytechnic' ? 'Polytechnic' : 'University'} options={schools[level]} selectedKey={schoolId}
            onSelectionChange={value => chooseSchool(level, value as SchoolId)} />
          {studyField}
        </FieldPair>
        <FieldPair kind="compact">
          <Selector label="Academic Period" options={periodOptions}
            selectedKey={semester} onSelectionChange={value => setSemester(value as AcademicPeriod)} />
          {yearField}
        </FieldPair>
      </> : <FieldPair kind="compact">{studyField}{yearField}</FieldPair>}
      {duplicate && <InlineNotice tone="warning" announcement="polite">You already have a Handbook for this period: {duplicate.name}.</InlineNotice>}
      <div className={styles.nameSection}>
        <TextField label="Handbook Name" value={name} onChange={setCustomName} validate={handbookNameError} />
      </div>
      <footer className={`${styles.actions} ${styles.end}`}>
        <Button type="submit" icon={<ChevronRight size={16} />} iconPosition="right" isPending={looking}>Next</Button>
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
      {step === 3 && <SpecialWeekFields weeks={dates.specialWeeks} errors={weekErrors} onChange={(kind, range) => {
        setDates(current => ({ ...current, specialWeeks: current.specialWeeks.map(item => item.kind === kind ? { ...item, ...range } : item) }));
        setWeekErrors(current => ({ ...current, [kind]: undefined }));
      }} />}
      {step === 4 && <UploadTimetablePanel {...timetableUpload} onContinue={onSkipTimetable} onEditManually={onEnterTimetableManually} onEnterManually={onEnterTimetableManually} />}
      {step === 3 && problem && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
      <footer className={actionsClass}>
        <Button type="button" variant="tonal" icon={<ChevronLeft size={16} />}
          onPress={() => changeStep(step - 1)}>Back</Button>
        {step < 4 ? <Button type="submit" icon={<ChevronRight size={16} />} iconPosition="right" isPending={step === 3 ? saving : undefined}>Next</Button>
          : <Button type="button" variant="plain" onPress={onSkipTimetable}>Skip for now</Button>}
      </footer>
    </form>
  );
}

function handoverMessage({ kind, name, end, days }: Handover): string {
  const ends = formatShortMonth(new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), new Date(`${end}T00:00:00Z`));
  const dayCount = `${days} ${days === 1 ? 'day' : 'days'}`;
  if (kind === 'joins') return `Starts the day after ${name} ends on ${ends}.`;
  if (kind === 'gap') return `Starts ${dayCount} after ${name} ends on ${ends}.`;
  return `Overlaps ${name} by ${dayCount}. It ends on ${ends}.`;
}
