// The narrow calendar's collapse stops and month/week navigation preserve the selected date.
import type { CalendarDate } from '@internationalized/date';
import type { SwipeDirection } from '../../gestures/verticalSwipe';

export type CalendarLayout = 'expanded' | 'compact' | 'week';
export const calendarLayouts: CalendarLayout[] = ['expanded', 'compact', 'week'];
export const calendarLayoutLabels: Record<CalendarLayout, string> = {
  expanded: 'Expanded month', compact: 'Month and day', week: 'Week and day',
};

export function stepCalendarLayout(layout: CalendarLayout, direction: SwipeDirection): CalendarLayout {
  const next = calendarLayouts.indexOf(layout) + (direction === 'up' ? 1 : -1);
  return calendarLayouts[next] ?? layout;
}

// Whether a swipe can change the state. scroller is the scrolling content it started on, if any: moving up scrolls
// that content, and moving down scrolls it back to its top first.
export function canSwipeCalendar(layout: CalendarLayout, direction: SwipeDirection, scroller: { scrolled: boolean } | null): boolean {
  if (scroller && (direction === 'up' || scroller.scrolled)) return false;
  return stepCalendarLayout(layout, direction) !== layout;
}

// The first day of the month on screen, and the selected date, which can belong to an adjacent month.
export type CalendarPosition = { month: CalendarDate; selected: CalendarDate };

// Where the calendar was left, so it can reopen there.
export type CalendarPlace = CalendarPosition & { layout: CalendarLayout };

export function navigateCalendar({ month, selected }: CalendarPosition, layout: CalendarLayout, direction: -1 | 1): CalendarPosition {
  if (layout === 'week') {
    const next = selected.add({ days: direction * 7 });
    return { month: next.set({ day: 1 }), selected: next };
  }
  const next = month.add({ months: direction });
  return { month: next, selected: next.set({ day: selected.day }) };
}
