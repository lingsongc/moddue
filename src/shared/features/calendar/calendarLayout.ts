// The narrow calendar's collapse stops and month/week navigation preserve the selected date.
import type { CalendarDate } from '@internationalized/date';

export type CalendarLayout = 'expanded' | 'compact' | 'week';
export const calendarLayouts: CalendarLayout[] = ['expanded', 'compact', 'week'];
export const calendarLayoutLabels: Record<CalendarLayout, string> = {
  expanded: 'Expanded month', compact: 'Month and day', week: 'Week and day',
};

export function snapCalendarLayout(layout: CalendarLayout, upwardDistance: number): CalendarLayout {
  const steps = Math.abs(upwardDistance) < 40 ? 0 : Math.sign(upwardDistance) * Math.max(1, Math.round(Math.abs(upwardDistance) / 100));
  return calendarLayouts[Math.max(0, Math.min(2, calendarLayouts.indexOf(layout) + steps))];
}

export function navigateCalendar(date: CalendarDate, layout: CalendarLayout, direction: -1 | 1): CalendarDate {
  return layout === 'week' ? date.add({ days: direction * 7 }) : date.add({ months: direction });
}
