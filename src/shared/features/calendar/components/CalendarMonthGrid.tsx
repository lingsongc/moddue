// Month dates with event bars and compact deadline cards, with adjacent-month dates filling complete weeks.
import type { CSSProperties } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import type { CalendarDate } from '@internationalized/date';
import { Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { eventRangeText, eventStatus, eventStatusLabels, startClock } from '../../events/eventDisplay';
import { deadlineDisplay } from '../../tasks/deadlineDisplay';
import type { EntryRef } from '../../tasks/taskActions';
import { moduleLabel } from '../../tasks/taskList';
import type { CalendarMonthDay } from '../calendarMonth';
import type { CalendarLayout } from '../calendarLayout';
import type { EventBar } from '../eventBars';
import styles from './CalendarMonth.module.css';

type CalendarMonthGridProps = {
  weeks: CalendarMonthDay[][];
  modules: ModuleRecord[];
  monthLabel: string;
  today: CalendarDate;
  now: Date;
  timeZone: string;
  onAdd?(date: CalendarDate): void;
  onOpenEntry?(entry: EntryRef): void;
  onOpenDay?(date: CalendarDate): void;
  layout?: CalendarLayout;
  selected?: CalendarDate;
};

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const fullDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const shortMonth = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' });

export function CalendarMonthGrid({ weeks, modules, monthLabel, today, now, timeZone, onAdd, onOpenEntry, onOpenDay, layout, selected }: CalendarMonthGridProps) {
  // How much each week needs below its dates, in bar heights: its bars, the button for further events, and part of a task.
  const weekLanes = weeks.map(week => Math.max(...week.map(day => day.lanes && day.lanes + Number(day.hiddenEvents > 0) + Number(day.tasks.length > 0))));
  return <div className={styles.gridContainer} data-layout={layout}
    style={{ '--month-week-count': weeks.length, '--month-lanes': weekLanes.reduce((total, lanes) => total + lanes, 0),
      '--selected-week-index': Math.max(0, weeks.findIndex(week => week.some(({ date }) => selected?.compare(date) === 0))) } as CSSProperties}>
    <div className={styles.monthGrid} role="table" aria-label={`${monthLabel} calendar`}>
      <div role="row" className={styles.weekdays}>
        {weekdays.map(day => <div key={day} role="columnheader" aria-label={day}>{day.slice(0, 3)}</div>)}
      </div>
      <div role="rowgroup" className={styles.outline}>
        <div className={styles.weekTrack}>
          {weeks.map((week, weekIndex) => <div role="row" key={week[0].date.toString()} className={styles.week}
            style={{ '--week-lanes': weekLanes[weekIndex] } as CSSProperties}
            data-selected-week={week.some(({ date }) => selected?.compare(date) === 0) || undefined}
            inert={layout === 'week' && !week.some(({ date }) => selected?.compare(date) === 0)}>
            {week.map(({ date, outsideMonth, tasks, bars, lanes, hiddenEvents }, index) => {
              const label = fullDate.format(date.toDate('UTC'));
              const isToday = date.compare(today) === 0;
              return <div key={date.toString()} role="cell" aria-label={label} aria-current={isToday ? 'date' : undefined}
                className={styles.day} data-outside={outsideMonth || undefined} data-selected={selected?.compare(date) === 0 || undefined}>
                {onOpenDay && <AriaButton className={styles.dayOpen} aria-label={`Open ${label}`} aria-haspopup={layout === 'expanded' ? 'dialog' : undefined}
                  data-day-trigger={date.toString()} aria-pressed={selected?.compare(date) === 0} onPress={() => onOpenDay(date)} />}
                <div className={styles.dateLine}>
                  <time dateTime={date.toString()} className={styles.date}>{date.day}</time>
                  {outsideMonth && (date.day === 1 || index === 0) && <span className={styles.monthName}>{shortMonth.format(date.toDate('UTC'))}</span>}
                  {onAdd && <Button className={styles.cellAdd} variant="tonal" iconOnly icon={<Plus />} height={28} iconSize={16}
                    aria-label={`Add task or event on ${label}`} aria-haspopup="dialog" onPress={() => onAdd(date)} />}
                </div>
                {lanes > 0 && <ul className={styles.events} style={{ '--lanes': lanes } as CSSProperties} aria-label={`Events starting ${label}`} aria-hidden={!bars.length || undefined}>
                  {bars.map(bar => <EventBarItem key={bar.event.record.id} bar={bar} module={modules.find(item => item.id === bar.event.record.moduleId)}
                    now={now} timeZone={timeZone} outside={outsideMonth && week[index + bar.span - 1].outsideMonth} onOpenEntry={onOpenEntry} />)}
                </ul>}
                {hiddenEvents > 0 && onOpenDay && <AriaButton className={styles.more} data-day-trigger={date.toString()} aria-haspopup="dialog"
                  aria-label={`${hiddenEvents} more ${hiddenEvents === 1 ? 'event' : 'events'} on ${label}`} onPress={() => onOpenDay(date)}>+{hiddenEvents} more</AriaButton>}
                {tasks.length > 0 && <ul className={styles.tasks} aria-label={`Deadlines for ${label}`}>
                  {tasks.map(({ record }) => {
                    const module = modules.find(item => item.id === record.moduleId);
                    const deadline = deadlineDisplay(record.deadline, record.status, { now, timeZone, format: 'time' })!;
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
                      {onOpenEntry && <AriaButton className={`${styles.task} ${styles.taskOpen}`} aria-label={description}
                        aria-haspopup="dialog" onPress={() => onOpenEntry({ kind: 'task', id: record.id })}>{content}</AriaButton>}
                      <span className={`${styles.task} ${onOpenEntry ? styles.taskCompact : ''}`} aria-label={description} title={description}>{content}</span>
                    </li>;
                  })}
                </ul>}
              </div>;
            })}
          </div>)}
        </div>
      </div>
    </div>
  </div>;
}

type EventBarItemProps = { bar: EventBar; module: ModuleRecord | undefined; now: Date; timeZone: string; outside: boolean; onOpenEntry?(entry: EntryRef): void };

// One event's bar for a week, placed in the day it starts and reaching over the days after it.
function EventBarItem({ bar, module, now, timeZone, outside, onOpenEntry }: EventBarItemProps) {
  const { id, title, when } = bar.event.record;
  const description = `${title}, ${moduleLabel(module)}, ${eventStatusLabels[eventStatus(when, now, timeZone)]}, ${eventRangeText(when, { now, timeZone })}`;
  const content = <>
    <span className={styles.eventTitle} aria-hidden="true">{title}</span>
    {!when.allDay && !bar.continuesBefore && <span className={styles.eventTime} aria-hidden="true">{startClock(when, timeZone)}</span>}
  </>;
  return <li className={styles.event} data-task-id={id} data-outside={outside || undefined} data-before={bar.continuesBefore || undefined} data-after={bar.continuesAfter || undefined}
    title={description} style={{ '--lane': bar.lane, '--span': bar.span, '--module-colour': module?.colour ? `var(--module-${module.colour})` : undefined } as CSSProperties}>
    {onOpenEntry && <AriaButton className={`${styles.eventBar} ${styles.taskOpen}`} aria-label={description} aria-haspopup="dialog"
      onPress={() => onOpenEntry({ kind: 'event', id })}>{content}</AriaButton>}
    <span className={`${styles.eventBar} ${onOpenEntry ? styles.taskCompact : ''}`} aria-label={description}>{content}</span>
  </li>;
}
