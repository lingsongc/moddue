// Month dates and compact deadline cards, with adjacent-month dates filling complete weeks.
import type { CSSProperties } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import type { CalendarDate } from '@internationalized/date';
import { Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { deadlineDisplay } from '../../tasks/deadlineDisplay';
import { moduleLabel } from '../../tasks/taskList';
import type { CalendarMonthDay } from '../calendarMonth';
import type { CalendarLayout } from '../calendarLayout';
import styles from './CalendarMonth.module.css';

type CalendarMonthGridProps = {
  weeks: CalendarMonthDay[][];
  modules: ModuleRecord[];
  monthLabel: string;
  today: CalendarDate;
  now: Date;
  timeZone: string;
  onAddTask?(date: CalendarDate): void;
  onOpenTask?(id: string): void;
  onOpenDay?(date: CalendarDate): void;
  layout?: CalendarLayout;
  selected?: CalendarDate;
  swipeEnabled?: boolean;
  monthWeekCount?: number;
};

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const fullDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const shortMonth = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' });

export function CalendarMonthGrid({ weeks, modules, monthLabel, today, now, timeZone, onAddTask, onOpenTask, onOpenDay, layout, selected, swipeEnabled, monthWeekCount = weeks.length }: CalendarMonthGridProps) {
  return <div className={styles.gridContainer} data-layout={layout} data-calendar-swipe={swipeEnabled || undefined}
    style={{ '--month-week-count': monthWeekCount } as CSSProperties}>
    <div className={styles.monthGrid} role="table" aria-label={`${monthLabel} deadlines`}>
      <div role="row" className={styles.weekdays}>
        {weekdays.map(day => <div key={day} role="columnheader" aria-label={day}>{day.slice(0, 3)}</div>)}
      </div>
      <div role="rowgroup" className={styles.outline}>
        {weeks.map(week => <div role="row" key={week[0].date.toString()} className={styles.week}>
          {week.map(({ date, outsideMonth, tasks }, index) => {
            const label = fullDate.format(date.toDate('UTC'));
            const isToday = date.compare(today) === 0;
            return <div key={date.toString()} role="cell" aria-label={label} aria-current={isToday ? 'date' : undefined}
              className={styles.day} data-outside={outsideMonth || undefined} data-selected={selected?.compare(date) === 0 || undefined}>
              {onOpenDay && <AriaButton className={styles.dayOpen} aria-label={`Open ${label}`} aria-haspopup="dialog"
                data-day-trigger={date.toString()} aria-pressed={selected?.compare(date) === 0} onPress={() => onOpenDay(date)} />}
              <div className={styles.dateLine}>
                <time dateTime={date.toString()} className={styles.date}>{date.day}</time>
                {outsideMonth && (date.day === 1 || index === 0) && <span className={styles.monthName}>{shortMonth.format(date.toDate('UTC'))}</span>}
                {onAddTask && <Button className={styles.cellAdd} variant="tonal" iconOnly icon={<Plus />} height={28} iconSize={16}
                  aria-label={`Add task on ${label}`} aria-haspopup="dialog" onPress={() => onAddTask(date)} />}
              </div>
              {tasks.length > 0 && <ul className={styles.tasks} aria-label={`Deadlines for ${label}`}>
                {tasks.map(({ record }) => {
                  const module = modules.find(item => item.id === record.moduleId);
                  const deadline = deadlineDisplay(record.deadline, record.status, { now, timeZone, timeOnly: true })!;
                  const description = `${record.title}, ${moduleLabel(module)}, ${deadline.stateLabel}, ${deadline.text}`;
                  const content = <>
                    <span className={styles.taskTitle} aria-hidden="true">{record.title}</span>
                    <span className={styles.taskMeta} aria-hidden="true">
                      <span className={styles.module}>{moduleLabel(module)}</span>
                      <time dateTime={record.deadline!.instant} className={styles.deadline}>{deadline.text}</time>
                    </span>
                  </>;
                  return <li key={record.id} data-task-id={record.id} title={description}
                    style={{ '--module-colour': module?.colour ? `var(--module-${module.colour})` : undefined } as CSSProperties}>
                    {onOpenTask && <AriaButton className={`${styles.task} ${styles.taskOpen}`} aria-label={description}
                      aria-haspopup="dialog" onPress={() => onOpenTask(record.id)}>{content}</AriaButton>}
                    <span className={`${styles.task} ${onOpenTask ? styles.taskCompact : ''}`} aria-label={description} title={description}>{content}</span>
                  </li>;
                })}
              </ul>}
            </div>;
          })}
        </div>)}
      </div>
    </div>
  </div>;
}
