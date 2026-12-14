// Calendar grid shared by single-date and date-range fields.
import { useState } from 'react';
import { Calendar, RangeCalendar, Heading, CalendarGrid, CalendarGridHeader, CalendarHeaderCell, CalendarGridBody, CalendarCell, Button } from 'react-aria-components';
import { ChevronLeft, ChevronRight } from '@keyline-icons/react';
import { useWeekStart } from '../../shell/weekStartPreference';
import styles from './Fields.module.css';

type CalendarCursor = { x: number; y: number; width: number; height: number };
export function PickerCalendar({ range = false }: { range?: boolean }) {
  const [cursor, setCursor] = useState<CalendarCursor | null>(null);
  const weekStart = useWeekStart();

  const content = <>
      <header className={styles.calendarHeader}>
        <Button slot="previous" className={styles.iconButton} aria-label="Previous month"><ChevronLeft size={20} aria-hidden="true" /></Button>
        <Heading className={styles.calendarHeading} />
        <Button slot="next" className={styles.iconButton} aria-label="Next month"><ChevronRight size={20} aria-hidden="true" /></Button>
      </header>
      <CalendarGrid className={styles.calendarGrid}>
        <CalendarGridHeader>{day => <CalendarHeaderCell className={styles.weekday}>{day}</CalendarHeaderCell>}</CalendarGridHeader>
        <CalendarGridBody>{date => <CalendarCell date={date} className={styles.day} />}</CalendarGridBody>
      </CalendarGrid>
      {cursor && <div aria-hidden="true" className={styles.calendarCursor} style={{
        width: cursor.width, height: cursor.height, transform: `translate(${cursor.x}px, ${cursor.y}px)`,
      }} />}
  </>;

  return (
    <div className={styles.calendar} data-range={range || undefined} onFocusCapture={event => {
      const cell = (event.target as HTMLElement).closest<HTMLElement>(`.${styles.day}`);
      if (!cell) { setCursor(null); return; }
      const root = event.currentTarget.getBoundingClientRect();
      const target = cell.getBoundingClientRect();
      setCursor({ x: target.x - root.x, y: target.y - root.y, width: target.width, height: target.height });
    }}>
      {range ? <RangeCalendar firstDayOfWeek={weekStart}>{content}</RangeCalendar> : <Calendar firstDayOfWeek={weekStart}>{content}</Calendar>}
    </div>
  );
}
