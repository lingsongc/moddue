// Complete month weeks, with saved tasks and events on their days in the viewer's timezone.
import { endOfMonth, endOfWeek, startOfWeek, type CalendarDate } from '@internationalized/date';
import type { WeekStart } from '../../shell/weekStartPreference';
import { endingDay } from '../../time/endingDay';
import type { ListedEvent } from '../events/data-access/eventRepository';
import { eventDays } from '../events/eventDisplay';
import type { ListedTask } from '../tasks/data-access/taskRepository';
import { selectTasks, type EntryListData } from '../entries/taskList';
import { fitWeek } from './dayCapacity';
import { weekEventBars, type EventBar } from './eventBars';

export type CalendarMonthDay = {
  date: CalendarDate;
  outsideMonth: boolean;
  /** Everything on the day, for its day view. */
  tasks: ListedTask[];
  events: ListedEvent[];
  /** The tasks that fit in the day's cell. */
  shownTasks: ListedTask[];
  /** The visible bars that start on this day. */
  bars: EventBar[];
  /** How many lanes visible bars need on this day, above its tasks. */
  lanes: number;
  /** How many of the day's tasks and events don't fit. */
  hiddenEntries: number;
};

export function calendarMonthDays(month: CalendarDate, data: Pick<EntryListData, 'tasks' | 'events'>, timeZone: string,
  { weekStart = 'mon', capacity = Infinity }: { weekStart?: WeekStart; capacity?: number } = {}): CalendarMonthDay[][] {
  const start = startOfWeek(month.set({ day: 1 }), 'en-GB', weekStart);
  const end = endOfWeek(endOfMonth(month), 'en-GB', weekStart);
  const { tasksByDay, events } = byDay(data, timeZone);
  const weeks: CalendarMonthDay[][] = [];
  for (let first = start; first.compare(end) <= 0; first = first.add({ days: 7 })) {
    const dates = Array.from({ length: 7 }, (_, index) => first.add({ days: index }));
    const bars = weekEventBars(dates, events, timeZone);
    const days = dates.map((date, index) => ({ date, tasks: tasksByDay.get(date.toString()) ?? [],
      covering: bars.filter(bar => bar.start <= index && bar.start + bar.span > index) }));
    const { laneLimit, shownTasks } = fitWeek(days.map(({ tasks, covering }) => ({ tasks: tasks.length, lanes: lanesOf(covering) })), capacity);
    weeks.push(days.map(({ date, tasks, covering }, index) => {
      const visible = covering.filter(bar => bar.lane < laneLimit);
      return { date, outsideMonth: date.month !== month.month || date.year !== month.year,
        tasks, shownTasks: tasks.slice(0, shownTasks[index]),
        events: covering.length ? eventsOn(events, date, timeZone) : [],
        bars: visible.filter(bar => bar.start === index),
        lanes: lanesOf(visible),
        hiddenEntries: covering.length - visible.length + tasks.length - shownTasks[index] };
    }));
  }
  return weeks;
}

/** Everything on one day, as its day view lists it. */
export function dayEntries(date: CalendarDate, data: Pick<EntryListData, 'tasks' | 'events'>, timeZone: string): { tasks: ListedTask[]; events: ListedEvent[] } {
  const { tasksByDay, events } = byDay(data, timeZone);
  return { tasks: tasksByDay.get(date.toString()) ?? [], events: eventsOn(events, date, timeZone) };
}

// Tasks by the day of their deadline and events by start, each in list order.
function byDay(data: Pick<EntryListData, 'tasks' | 'events'>, timeZone: string) {
  const tasksByDay = new Map<string, ListedTask[]>();
  const events: ListedEvent[] = [];
  // Every status is included, so the current time doesn't change the result.
  const ordered = selectTasks({ ...data, modules: [] }, { tab: 'all', moduleIds: [], categoryIds: [], sort: 'date', reversed: false, ongoing: true },
    { now: new Date(0), timeZone });
  for (const entry of ordered) {
    if (entry.kind === 'event') { events.push(entry); continue; }
    if (!entry.record.deadline) continue;
    const date = endingDay(new Date(entry.record.deadline.instant), timeZone).toString();
    tasksByDay.set(date, [...tasksByDay.get(date) ?? [], entry]);
  }
  return { tasksByDay, events };
}

function lanesOf(bars: EventBar[]): number {
  return Math.max(0, ...bars.map(bar => bar.lane + 1));
}

function eventsOn(events: ListedEvent[], date: CalendarDate, timeZone: string): ListedEvent[] {
  return events.filter(event => {
    const { first, last } = eventDays(event.record.when, timeZone);
    return first.compare(date) <= 0 && last.compare(date) >= 0;
  });
}
