// Complete Monday-first month weeks, with saved tasks and events on their days in the viewer's timezone.
import { endOfMonth, endOfWeek, startOfWeek, type CalendarDate } from '@internationalized/date';
import { endingDay } from '../../time/endingDay';
import type { ListedEvent } from '../events/data-access/eventRepository';
import { eventDays } from '../events/eventDisplay';
import type { ListedTask } from '../tasks/data-access/taskRepository';
import { selectTasks, type EntryListData } from '../tasks/taskList';
import { weekEventBars, type EventBar } from './eventBars';

export type CalendarMonthDay = {
  date: CalendarDate;
  outsideMonth: boolean;
  tasks: ListedTask[];
  events: ListedEvent[];
  /** The visible bars that start on this day. */
  bars: EventBar[];
  /** How many lanes visible bars need on this day, above its tasks. */
  lanes: number;
  hiddenEvents: number;
};

const visibleLanes = 3;

export function calendarMonthDays(month: CalendarDate, data: Pick<EntryListData, 'tasks' | 'events'>, timeZone: string): CalendarMonthDay[][] {
  const start = startOfWeek(month.set({ day: 1 }), 'en-GB');
  const end = endOfWeek(endOfMonth(month), 'en-GB');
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
  const weeks: CalendarMonthDay[][] = [];
  for (let monday = start; monday.compare(end) <= 0; monday = monday.add({ days: 7 })) {
    const dates = Array.from({ length: 7 }, (_, index) => monday.add({ days: index }));
    const bars = weekEventBars(dates, events, timeZone);
    weeks.push(dates.map((date, index) => {
      const covering = bars.filter(bar => bar.start <= index && bar.start + bar.span > index);
      const visible = covering.filter(bar => bar.lane < visibleLanes);
      return { date, outsideMonth: date.month !== month.month || date.year !== month.year,
        tasks: tasksByDay.get(date.toString()) ?? [],
        events: covering.length ? events.filter(event => isOn(event, date, timeZone)) : [],
        bars: visible.filter(bar => bar.start === index),
        lanes: Math.max(0, ...visible.map(bar => bar.lane + 1)),
        hiddenEvents: covering.length - visible.length };
    }));
  }
  return weeks;
}

function isOn(event: ListedEvent, date: CalendarDate, timeZone: string): boolean {
  const { first, last } = eventDays(event.record.when, timeZone);
  return first.compare(date) <= 0 && last.compare(date) >= 0;
}
