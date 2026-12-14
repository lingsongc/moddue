// Handbook date fields shared by Handbook setup and Edit Handbook: a period's Start and End pickers, and the special weeks,
// each with a date range under the school's name for it. Each field shows its own problem from the setup date checks.
import type { ReactNode } from 'react';
import { parseDate } from '@internationalized/date';
import { DatePicker } from '../../../components/Fields/DatePicker';
import { DateRangePicker } from '../../../components/Fields/DateRangePicker';
import { FieldPair } from '../../../components/Fields/FieldPair';
import type { SpecialWeekKind } from '../schools';
import type { SetupWeek, WeekProblems } from '../setupDates';
import styles from './HandbookDateFields.module.css';

// The error shows under Start while the start date is missing, and under End otherwise. Children show below the dates.
export function PeriodFields({ title, caption, value, error, onChange, children }: {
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
        {caption && <span className={styles.caption}>{caption}</span>}
      </div>
      <FieldPair kind="dates">
        <DatePicker label="Start" value={start} isInvalid={Boolean(error)} errorMessage={startError}
          onChange={date => onChange([date?.toString() ?? '', value[1]])} />
        <DatePicker label="End" minValue={start ?? undefined} value={end} isInvalid={Boolean(error)} errorMessage={endError}
          onChange={date => onChange([value[0], date?.toString() ?? ''])} />
      </FieldPair>
      {children}
    </section>
  );
}

export function SpecialWeekFields({ weeks, errors, onChange }: {
  weeks: SetupWeek[];
  errors: WeekProblems;
  onChange: (kind: SpecialWeekKind, range: { start: string; end: string }) => void;
}) {
  return (
    <div className={styles.periodList}>
      {weeks.map((week, index) => (
        <section key={week.kind} className={styles.periodRow}>
          <div className={styles.periodLabel}>
            <span className={styles.periodIndex}>{String(index + 1).padStart(2, '0')}</span>
            <h3>{week.label}</h3>
          </div>
          <DateRangePicker label={week.label} isInvalid={Boolean(errors[week.kind])} errorMessage={errors[week.kind]}
            value={week.start && week.end ? { start: parseDate(week.start), end: parseDate(week.end) } : null}
            onChange={value => onChange(week.kind, { start: value?.start.toString() ?? '', end: value?.end.toString() ?? '' })} />
        </section>
      ))}
    </div>
  );
}
