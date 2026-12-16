// Month dates with event and deadline chips, as many as fit, with adjacent-month dates filling complete weeks.
import type { CSSProperties, ReactNode, Ref } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { isWeekend, type CalendarDate } from '@internationalized/date';
import { Circle, CircleAlert, CircleCheck, Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { Tooltip } from '../../../components/Tooltip/Tooltip';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { eventRangeText, eventStatus, eventStatusLabels, startClock } from '../../events/eventDisplay';
import type { ListedTask } from '../../tasks/data-access/taskRepository';
import { deadlineDisplay } from '../../tasks/deadlineDisplay';
import { formatShortMonth } from '../../../time/shortMonths';
import type { EntryRef } from '../../entries/taskActions';
import { moduleLabel } from '../../entries/taskList';
import { conflictNote } from '../../entries/conflicts';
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
  ref?: Ref<HTMLDivElement>;
};

const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long' });
const fullDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const shortMonth = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' });

export function CalendarMonthGrid({ weeks, modules, monthLabel, today, now, timeZone, onAdd, onOpenEntry, onOpenDay, layout, selected, ref }: CalendarMonthGridProps) {
  // How many lines each week needs below its dates.
  const weekLines = weeks.map(week => Math.max(...week.map(day => day.lanes + day.shownTasks.length + Number(day.hiddenEntries > 0))));
  // Narrow chips are previews: the whole date opens its day.
  const openEntry = layout ? undefined : onOpenEntry;
  return <div ref={ref} className={styles.gridContainer} data-layout={layout} data-first-day-weekend={isWeekend(weeks[0][0].date, 'en-GB') || undefined}
    style={{ '--month-week-count': weeks.length, '--month-lines': weekLines.reduce((total, lines) => total + lines, 0),
      '--selected-week-index': Math.max(0, weeks.findIndex(week => week.some(({ date }) => selected?.compare(date) === 0))) } as CSSProperties}>
    <div className={styles.monthGrid} role="table" aria-label={`${monthLabel} calendar`}>
      <div role="row" className={styles.weekdays}>
        {weeks[0].map(({ date }) => weekday.format(date.toDate('UTC'))).map(day => <div key={day} role="columnheader" aria-label={day}>{day.slice(0, 3)}</div>)}
      </div>
      <div role="rowgroup" className={styles.outline}>
        <div className={styles.weekTrack}>
          {weeks.map((week, weekIndex) => <div role="row" key={week[0].date.toString()} className={styles.week}
            style={{ '--week-lines': weekLines[weekIndex] } as CSSProperties}
            data-selected-week={week.some(({ date }) => selected?.compare(date) === 0) || undefined}
            inert={layout === 'week' && !week.some(({ date }) => selected?.compare(date) === 0)}>
            {week.map(({ date, outsideMonth, shownTasks, bars, lanes, hiddenEntries }, index) => {
              const label = fullDate.format(date.toDate('UTC'));
              const isToday = date.compare(today) === 0;
              return <div key={date.toString()} role="cell" aria-label={label} aria-current={isToday ? 'date' : undefined}
                className={styles.day} data-weekend={isWeekend(date, 'en-GB') || undefined} data-outside={outsideMonth || undefined} data-selected={selected?.compare(date) === 0 || undefined}>
                {onOpenDay && <AriaButton className={styles.dayOpen} aria-label={`Open ${label}`} aria-haspopup={layout === 'expanded' ? 'dialog' : undefined}
                  data-day-trigger={date.toString()} aria-pressed={selected?.compare(date) === 0} onPress={() => onOpenDay(date)} />}
                <div className={styles.dateLine}>
                  <time dateTime={date.toString()} className={styles.date}>{date.day}</time>
                  {outsideMonth && (date.day === 1 || index === 0) && <span className={styles.monthName}>{formatShortMonth(shortMonth, date.toDate('UTC'))}</span>}
                  {onAdd && <Button className={styles.cellAdd} variant="tonal" iconOnly icon={<Plus />} height={28} iconSize={16}
                    aria-label={`Add task or event on ${label}`} aria-haspopup="dialog" onPress={() => onAdd(date)} />}
                </div>
                {lanes > 0 && <ul className={styles.events} style={{ '--lanes': lanes } as CSSProperties} aria-label={`Events starting ${label}`} aria-hidden={!bars.length || undefined}>
                  {bars.map(bar => <EventBarItem key={bar.event.record.id} bar={bar} module={modules.find(item => item.id === bar.event.record.moduleId)}
                    now={now} timeZone={timeZone} outside={outsideMonth && week[index + bar.span - 1].outsideMonth} onOpenEntry={openEntry} />)}
                </ul>}
                {shownTasks.length > 0 && <ul className={styles.tasks} aria-label={`Deadlines for ${label}`}>
                  {shownTasks.map(task => <TaskItem key={task.record.id} task={task} module={modules.find(item => item.id === task.record.moduleId)}
                    now={now} timeZone={timeZone} onOpenEntry={openEntry} />)}
                </ul>}
                {hiddenEntries > 0 && (onOpenDay && (!layout || layout === 'expanded')
                  ? <AriaButton className={styles.more} data-day-trigger={date.toString()} aria-haspopup="dialog"
                      aria-label={`${hiddenEntries} more on ${label}`} onPress={() => onOpenDay(date)}>+{hiddenEntries} more</AriaButton>
                  : <span className={styles.more} aria-hidden="true">+{hiddenEntries} more</span>)}
              </div>;
            })}
          </div>)}
        </div>
      </div>
    </div>
  </div>;
}

type ChipProps = { entry: EntryRef; details: string; icon?: ReactNode; title: string; time?: ReactNode; onOpenEntry?(entry: EntryRef): void };

// A task or event in the module's colour: its title, then its time where there is one. Chips that open show the full text in a tooltip.
function Chip({ entry, details, icon, title, time, onOpenEntry }: ChipProps) {
  const description = `${title}, ${details}`;
  const content = <>{icon}<span className={styles.chipTitle} aria-hidden="true">{title}</span>{time && <span className={styles.chipTime} aria-hidden="true">{time}</span>}</>;
  return onOpenEntry
    ? <Tooltip label={title} detail={details}><AriaButton className={`${styles.chip} ${styles.chipOpen}`} aria-label={description} aria-haspopup="dialog" onPress={() => onOpenEntry(entry)}>{content}</AriaButton></Tooltip>
    : <span className={styles.chip} role="img" aria-label={description}>{content}</span>;
}

type TaskItemProps = { task: ListedTask; module: ModuleRecord | undefined; now: Date; timeZone: string; onOpenEntry?(entry: EntryRef): void };

export function TaskItem({ task: { record, conflicts }, module, now, timeZone, onOpenEntry }: TaskItemProps) {
  const deadline = deadlineDisplay(record.deadline, record.status, { now, timeZone, format: 'time', start: record.start })!;
  const details = `${moduleLabel(module)}, ${deadline.stateLabel}, ${deadline.text}${conflicts ? conflictNote : ''}`;
  const Icon = deadline.state === 'done' ? CircleCheck : deadline.state === 'overdue' ? CircleAlert : Circle;
  return <li data-task-id={record.id} style={moduleColour(module)}>
    <Chip entry={{ kind: 'task', id: record.id }} details={details} icon={<Icon size={12} className={styles.chipIcon} aria-hidden="true" />}
      title={record.title} time={<time dateTime={record.deadline!.instant}>{deadline.text}</time>} onOpenEntry={onOpenEntry} />
  </li>;
}

type EventBarItemProps = { bar: EventBar; module: ModuleRecord | undefined; now: Date; timeZone: string; outside: boolean; onOpenEntry?(entry: EntryRef): void };

// One event's bar for a week, placed in the day it starts and reaching over the days after it.
export function EventBarItem({ bar, module, now, timeZone, outside, onOpenEntry }: EventBarItemProps) {
  const { id, title, when } = bar.event.record;
  const details = `${moduleLabel(module)}, ${eventStatusLabels[eventStatus(when, now, timeZone)]}, ${eventRangeText(when, { now, timeZone })}${bar.event.conflicts ? conflictNote : ''}`;
  return <li className={styles.event} data-task-id={id} data-outside={outside || undefined}
    style={{ '--lane': bar.lane, '--span': bar.span, ...moduleColour(module) } as CSSProperties}>
    <Chip entry={{ kind: 'event', id }} details={details} title={title}
      time={!when.allDay && !bar.continuesBefore ? startClock(when, timeZone) : undefined} onOpenEntry={onOpenEntry} />
  </li>;
}

function moduleColour(module: ModuleRecord | undefined) {
  return { '--module-colour': module?.colour ? `var(--module-${module.colour})` : undefined } as CSSProperties;
}
