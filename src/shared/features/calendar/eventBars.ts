// Places a week's events as bars across the days they cover, each in a lane that stays the same for the whole week.
import type { CalendarDate } from '@internationalized/date';
import type { ListedEvent } from '../events/data-access/eventRepository';
import { eventDays, eventStart } from '../events/eventDisplay';

export type EventBar = {
  event: ListedEvent;
  /** The weekday the bar starts on, from 0 for Monday. */
  start: number;
  span: number;
  lane: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
};

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function weekEventBars(week: readonly CalendarDate[], events: readonly ListedEvent[], timeZone: string): EventBar[] {
  const monday = week[0], sunday = week[week.length - 1];
  const placed = events.map(event => ({ event, ...eventDays(event.record.when, timeZone) }))
    .filter(({ first, last }) => first.compare(sunday) <= 0 && last.compare(monday) >= 0)
    .sort((a, b) => a.first.compare(b.first) || b.last.compare(a.last)
      || eventStart(a.event.record.when, timeZone) - eventStart(b.event.record.when, timeZone)
      || collator.compare(a.event.record.title, b.event.record.title)
      || a.event.createdAt - b.event.createdAt || a.event.record.id.localeCompare(b.event.record.id));
  const bars: EventBar[] = [];
  for (const { event, first, last } of placed) {
    const start = Math.max(0, first.compare(monday));
    const end = Math.min(week.length - 1, last.compare(monday));
    const taken = new Set(bars.filter(bar => bar.start <= end && bar.start + bar.span > start).map(bar => bar.lane));
    let lane = 0;
    while (taken.has(lane)) lane += 1;
    bars.push({ event, start, span: end - start + 1, lane, continuesBefore: first.compare(monday) < 0, continuesAfter: last.compare(sunday) > 0 });
  }
  return bars;
}
