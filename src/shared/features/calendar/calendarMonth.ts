// Complete Monday-first month weeks and saved deadlines grouped in the viewer's timezone.
import { endOfMonth, endOfWeek, fromDate, startOfWeek, toCalendarDate, type CalendarDate } from '@internationalized/date';
import type { ListedTask } from '../tasks/data-access/taskRepository';
import { selectTasks } from '../tasks/taskList';

export type CalendarMonthDay = { date: CalendarDate; outsideMonth: boolean; tasks: ListedTask[] };

export function calendarMonthDays(month: CalendarDate, tasks: readonly ListedTask[], timeZone: string): CalendarMonthDay[][] {
  const start = startOfWeek(month.set({ day: 1 }), 'en-GB');
  const end = endOfWeek(endOfMonth(month), 'en-GB');
  const grouped = new Map<string, ListedTask[]>();
  const ordered = selectTasks({ tasks: [...tasks], modules: [] }, {
    tab: 'all', moduleIds: [], sort: 'date', reversed: false, ongoing: true,
  });
  for (const task of ordered) {
    if (!task.record.deadline) continue;
    const date = toCalendarDate(fromDate(new Date(task.record.deadline.instant), timeZone)).toString();
    const group = grouped.get(date) ?? [];
    group.push(task);
    grouped.set(date, group);
  }
  const weeks: CalendarMonthDay[][] = [];
  for (let date = start; date.compare(end) <= 0; date = date.add({ days: 1 })) {
    if (weeks.length === 0 || weeks[weeks.length - 1].length === 7) weeks.push([]);
    weeks[weeks.length - 1].push({ date, outsideMonth: date.month !== month.month || date.year !== month.year,
      tasks: grouped.get(date.toString()) ?? [] });
  }
  return weeks;
}
