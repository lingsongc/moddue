import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CalendarDate, parseDate } from '@internationalized/date';
import { calendarMonthDays } from '../../src/shared/features/calendar/calendarMonth';
import { weekEventBars } from '../../src/shared/features/calendar/eventBars';
import type { ListedEvent } from '../../src/shared/features/events/data-access/eventRepository';
import { createEventWhen } from '../../src/shared/features/events/domain/event';

const zone = 'Asia/Singapore';

function event(id: string, startDate: string, endDate = startDate, startTime: string | null = null, endTime: string | null = null, createdAt = 1): ListedEvent {
  return { createdAt, record: { schemaVersion: 1, appDataId: 'data', id, title: id, moduleId: null,
    when: createEventWhen({ startDate, endDate, startTime, endTime }, zone) } };
}
const week = (monday: string) => Array.from({ length: 7 }, (_, index) => parseDate(monday).add({ days: index }));
const bars = (monday: string, events: ListedEvent[]) => weekEventBars(week(monday), events, zone);
const lanes = (monday: string, events: ListedEvent[]) => Object.fromEntries(bars(monday, events).map(bar => [bar.event.record.id, bar.lane]));
const june = (events: ListedEvent[]) => calendarMonthDays(new CalendarDate(2026, 6, 1), { tasks: [], events }, zone, { capacity: 3 }).flat();
const dayOf = (events: ListedEvent[], date: string) => june(events).find(day => day.date.toString() === date)!;

test('an event across two weeks has a bar in each, marked where it continues', () => {
  const camp = event('Camp', '2026-06-13', '2026-06-16');
  const shape = (monday: string) => bars(monday, [camp]).map(({ event: _, ...bar }) => bar);
  assert.deepEqual(shape('2026-06-08'), [{ start: 5, span: 2, lane: 0, continuesBefore: false, continuesAfter: true }]);
  assert.deepEqual(shape('2026-06-15'), [{ start: 0, span: 2, lane: 0, continuesBefore: true, continuesAfter: false }]);
  assert.deepEqual(shape('2026-06-22'), []);
});

test('overlapping events get separate lanes, and a later event reuses a free one', () => {
  assert.deepEqual(lanes('2026-06-08', [event('First', '2026-06-08', '2026-06-10'), event('Second', '2026-06-09', '2026-06-12'), event('Third', '2026-06-11')]),
    { First: 0, Second: 1, Third: 0 });
});

test('bars starting on one day put the longest first, then the earliest, the title, the oldest and the ID', () => {
  const events = [event('d', '2026-06-08', '2026-06-08', null, null, 2), event('c', '2026-06-08', '2026-06-08', null, null, 2), event('Short', '2026-06-08', '2026-06-08', '14:00', '15:00'), event('Long', '2026-06-08', '2026-06-09')];
  events[0].record.title = events[1].record.title = 'Same';
  const order = (list: ListedEvent[]) => bars('2026-06-08', list).sort((a, b) => a.lane - b.lane).map(bar => bar.event.record.id);
  assert.deepEqual(order(events), ['Long', 'c', 'd', 'Short']);
  assert.deepEqual(order([...events].reverse()), ['Long', 'c', 'd', 'Short']);
});

test('every day a bar covers keeps its lane free, and lists the event', () => {
  const events = [event('Camp', '2026-06-09', '2026-06-11')];
  for (const date of ['2026-06-09', '2026-06-10', '2026-06-11']) {
    assert.equal(dayOf(events, date).lanes, 1);
    assert.equal(dayOf(events, date).events.length, 1);
  }
  assert.equal(dayOf(events, '2026-06-09').bars.length, 1);
  assert.equal(dayOf(events, '2026-06-10').bars.length, 0);
  assert.equal(dayOf(events, '2026-06-12').lanes, 0);
});

test('a day with too many events counts those it hides and still lists them all', () => {
  const day = dayOf(['a', 'b', 'c', 'd', 'e'].map(id => event(id, '2026-06-12')), '2026-06-12');
  assert.equal(day.bars.length, 2);
  assert.equal(day.lanes, 2);
  assert.equal(day.hiddenEntries, 3);
  assert.deepEqual(day.events.map(item => item.record.id), ['a', 'b', 'c', 'd', 'e']);
});

test('an event ending at midnight is not on the day that begins then', () => {
  const events = [event('Party', '2026-06-12', '2026-06-12', '22:00', '00:00')];
  assert.equal(dayOf(events, '2026-06-12').events.length, 1);
  assert.equal(dayOf(events, '2026-06-13').events.length, 0);
});
