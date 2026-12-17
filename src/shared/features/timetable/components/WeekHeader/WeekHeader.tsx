// Bar above the timetable, laid out like the calendar's month bar and the same height in both views. The shared icon
// tabs choose Current or Overall. Current shows the viewed week's name over its dates with previous and next arrows;
// Overall shows its name over "All weeks" without arrows. The square Today button shows the code of
// this week (W3, RC, RW, EX, HO, V) and only works in Current.
import { ChevronLeft, ChevronRight, CalendarDays, GridSquares } from '@keyline-icons/react';
import { CalendarDays as CalendarDaysFill, GridSquares as GridSquaresFill } from '@keyline-icons/react/fill';
import { Button } from '../../../../components/Button/Button';
import { Tabs } from '../../../../components/Tabs/Tabs';
import { weekCode, weekLabel, type AcademicWeek } from '../../academicWeeks';
import styles from './WeekHeader.module.css';

export type TimetableView = 'current' | 'overall';
type WeekControls = { week: AcademicWeek; weeks: AcademicWeek[]; todayWeek: AcademicWeek; canGoBack: boolean; canGoForward: boolean; onPrevious(): void; onNext(): void; onToday(): void };
type WeekHeaderProps = { view: TimetableView; onViewChange(view: TimetableView): void; weekControls?: WeekControls };

const dayMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortDate = (date: string) => dayMonth.format(new Date(`${date}T00:00:00Z`));

// Every title and date line the bar can show, laid out invisibly so the title column keeps the width of the longest.
function sizerTexts(weeks: AcademicWeek[]): { name: string; dates: string }[] {
  return [{ name: 'Overall', dates: 'All weeks' }, ...weeks.map(week => ({ name: weekLabel(week), dates: `${shortDate(week.start)} – ${shortDate(week.end)}` }))];
}

export function WeekHeader({ view, onViewChange, weekControls }: WeekHeaderProps) {
  const inCurrent = view === 'current' && weekControls;
  const title = inCurrent ? weekLabel(weekControls.week) : 'Overall';
  const detail = inCurrent ? `${shortDate(weekControls.week.start)} – ${shortDate(weekControls.week.end)}` : 'All weeks';
  return <div className={styles.bar}><div className={styles.header} data-single={!weekControls || undefined}>
    <div className={styles.controls}>
      <div className={styles.title} role="group" aria-label={inCurrent ? 'Viewed week' : 'Viewed timetable'} aria-live="polite">
        <div className={styles.shown}>
          <h2 className={styles.heading}>{title}</h2>
          <span>{detail}</span>
        </div>
        {weekControls && sizerTexts(weekControls.weeks).map(({ name, dates }) => <div key={name + dates} className={styles.sizer} aria-hidden="true">
          <div className={styles.heading}>{name}</div><span>{dates}</span>
        </div>)}
      </div>
      {inCurrent && <div className={styles.arrows}>
        <Button variant="plain" iconOnly icon={<ChevronLeft />} aria-label="Previous week" expandTouchTarget
          isDisabled={!weekControls.canGoBack} onPress={weekControls.onPrevious} />
        <Button variant="plain" iconOnly icon={<ChevronRight />} aria-label="Next week" expandTouchTarget
          isDisabled={!weekControls.canGoForward} onPress={weekControls.onNext} />
      </div>}
    </div>
    {weekControls && <div className={styles.viewTabs}>
      <Tabs iconOnly aria-label="Timetable view" selectedKey={view} onSelectionChange={key => onViewChange(key === 'overall' ? 'overall' : 'current')} items={[
        { id: 'current', label: 'Current week', icon: <CalendarDays size={20} />, selectedIcon: <CalendarDaysFill size={20} />, children: null },
        { id: 'overall', label: 'Overall timetable', icon: <GridSquares size={20} />, selectedIcon: <GridSquaresFill size={20} />, children: null },
      ]} />
    </div>}
    {weekControls && <Button variant="outline" width={40} padding={0} aria-label="Today" expandTouchTarget
      className={`${styles.today} ${inCurrent ? '' : styles.todayStatic}`} aria-disabled={!inCurrent || undefined}
      onPress={() => { if (inCurrent) weekControls.onToday(); }}>{weekCode(weekControls.todayWeek)}</Button>}
  </div></div>;
}
