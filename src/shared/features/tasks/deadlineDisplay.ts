// Task deadline urgency and relative or compact date text in the viewer's timezone.
import { fromDate, toCalendarDate } from '@internationalized/date';
import type { Deadline, TaskStatus } from './domain/task';

export type DeadlineState = 'upcoming' | 'soon' | 'overdue' | 'done';
export type DeadlineDisplay = { state: DeadlineState; stateLabel: string; text: string };
export type DeadlineFormat = 'time' | 'compact';
/** An exam's start shows the time as a range up to the deadline. */
type DisplayOptions = { now: Date; timeZone: string; format?: DeadlineFormat; start?: Deadline | null };

const soonWindow = 3 * 24 * 60 * 60 * 1000;
const stateLabels: Record<DeadlineState, string> = { upcoming: 'Due', soon: 'Due soon', overdue: 'Overdue', done: 'Done' };
const rangeStateLabels: Record<DeadlineState, string> = { upcoming: 'Scheduled', soon: 'Soon', overdue: 'Ended', done: 'Done' };

export function deadlineDisplay(deadline: Deadline | null, status: TaskStatus, options: DisplayOptions): DeadlineDisplay | null {
  if (!deadline) return null;
  const due = new Date(deadline.instant);
  const state = deadlineState(due, status, options.now);
  return { state, stateLabel: (options.start ? rangeStateLabels : stateLabels)[state], text: formatDeadline(due, options) };
}

function deadlineState(due: Date, status: TaskStatus, now: Date): DeadlineState {
  if (status === 'done') return 'done';
  const remaining = due.getTime() - now.getTime();
  if (remaining < 0) return 'overdue';
  return remaining <= soonWindow ? 'soon' : 'upcoming';
}

function formatDeadline(due: Date, { now, timeZone, format, start }: DisplayOptions): string {
  const part = partsIn(due, timeZone);
  const endTime = `${part.hour}:${part.minute}`;
  const startPart = start ? partsIn(new Date(start.instant), timeZone) : null;
  const time = startPart ? `${startPart.hour}:${startPart.minute}–${endTime}` : endTime;
  // The calendar puts a midnight deadline on the day before, where it is that day's 24:00.
  if (format === 'time') return time === '00:00' ? '24:00' : time;
  if (format === 'compact') return `${part.day.padStart(2, '0')} ${part.month}, ${time}`;
  const dueDay = toCalendarDate(fromDate(due, timeZone));
  const today = toCalendarDate(fromDate(now, timeZone));
  if (dueDay.compare(today) === 0) return `Today, ${time}`;
  if (dueDay.compare(today.add({ days: 1 })) === 0) return `Tomorrow, ${time}`;
  const year = part.year === partsIn(now, timeZone).year ? '' : ` ${part.year}`;
  return `${part.weekday} ${part.day} ${part.month}${year}, ${time}`;
}

function partsIn(date: Date, timeZone: string): Record<string, string> {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  return Object.fromEntries(format.formatToParts(date).map(({ type, value }) => [type, type === 'month' ? value.slice(0, 3) : value]));
}
