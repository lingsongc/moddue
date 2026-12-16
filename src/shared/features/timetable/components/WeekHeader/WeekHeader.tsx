// Week bar above the Current timetable: the viewed week's name and dates between previous and next arrows, with Today
// when another week is showing.
import { ChevronLeft, ChevronRight } from '@keyline-icons/react';
import { Button } from '../../../../components/Button/Button';
import type { AcademicWeek } from '../../academicWeeks';
import { weekLabel } from '../../academicWeeks';
import styles from './WeekHeader.module.css';

type WeekHeaderProps = {
  week: AcademicWeek; canGoBack: boolean; canGoForward: boolean; showToday: boolean;
  onPrevious(): void; onNext(): void; onToday(): void;
};

const dayMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortDate = (date: string) => dayMonth.format(new Date(`${date}T00:00:00Z`));

export function WeekHeader({ week, canGoBack, canGoForward, showToday, onPrevious, onNext, onToday }: WeekHeaderProps) {
  return <div className={styles.header}>
    <Button variant="plain" iconOnly icon={<ChevronLeft size={20} />} aria-label="Previous week" isDisabled={!canGoBack} onPress={onPrevious} />
    <div className={styles.week} role="group" aria-label="Viewed week" aria-live="polite">
      <strong>{weekLabel(week)}</strong>
      <span>{shortDate(week.start)} – {shortDate(week.end)}</span>
    </div>
    <Button variant="plain" iconOnly icon={<ChevronRight size={20} />} aria-label="Next week" isDisabled={!canGoForward} onPress={onNext} />
    {showToday && <Button variant="tonal" onPress={onToday}>Today</Button>}
  </div>;
}
