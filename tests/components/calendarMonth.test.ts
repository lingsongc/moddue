import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { registerHooks } from 'node:module';
import { CalendarDate } from '@internationalized/date';
import { calendarMonthDays } from '../../src/shared/features/calendar/calendarMonth';
import { createEventWhen } from '../../src/shared/features/events/domain/event';
import { createDeadline } from '../../src/shared/features/tasks/domain/task';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('.css')) return { format: 'module', source: 'export default {}', shortCircuit: true };
  if (url.endsWith('/LinkedFiles.tsx')) return { format: 'module', shortCircuit: true, source: 'export function LinkedFiles() { return null; }' };
  if (url.endsWith('/DialogOrSheet.tsx')) return { format: 'module', shortCircuit: true,
    source: `import { createElement } from 'react'; export function DialogOrSheet({title, headerActions, children, footer}) {
      return createElement('section', null, createElement('header', null, createElement('h2', null, title), headerActions), children, footer); }` };
  if (url.endsWith('/useTaskList.ts')) return { format: 'module',
    source: 'export function useTaskList() { return { query: { status: "loaded", value: { tasks: [], events: [], modules: [] } }, retry() {} }; } export function useEntryDetails() {} export function useTaskDetails(id) { if (!id) throw new Error("Read details without a task"); return { query: { status: "loaded", value: { deleted: false, record: { id, title: "Read chapter", category: "assignment", moduleId: null, status: "pending", deadline: null } } }, retry() {} }; } export function useEventDetails(id) { return { query: { status: "loaded", value: { deleted: false, record: { id, title: "Open day", moduleId: null, when: { allDay: true, startDate: "2026-12-12", endDate: "2026-12-12" } } } }, retry() {} }; }', shortCircuit: true };
  return nextLoad(url, context);
} });
const { CalendarMonthGrid } = await import('../../src/shared/features/calendar/components/CalendarMonthGrid');
const { CalendarMonthView } = await import('../../src/shared/features/calendar/components/CalendarMonthView');
const { CalendarDayView } = await import('../../src/shared/features/calendar/components/CalendarDayView');
const { CalendarViewSelect } = await import('../../src/shared/features/calendar/components/CalendarViewSelect');
cssHook.deregister();

const none = { tasks: [], events: [] };
const event = (id: string, endDate = '2026-06-12', startTime: string | null = null, endTime: string | null = null) => ({ createdAt: 1, record: {
  schemaVersion: 1 as const, appDataId: 'data', id, title: id, moduleId: null, when: createEventWhen({ startDate: '2026-06-12', endDate, startTime, endTime }, 'UTC') } });

test('calendar dates and deadlines expose full accessible names and the viewer-local time', () => {
  const date = new CalendarDate(2026, 12, 1);
  const weeks = calendarMonthDays(date, { events: [], tasks: [{ createdAt: 1, record: { schemaVersion: 1, appDataId: 'data', id: 'task',
    title: 'Submit <script> safely', category: 'admin', moduleId: null, status: 'pending', deadline: createDeadline('2026-12-12', '23:59', 'Asia/Singapore') } }] }, 'UTC');
  const html = renderToStaticMarkup(createElement(CalendarMonthGrid, { weeks, modules: [], monthLabel: 'December 2026',
    today: new CalendarDate(2026, 12, 12), now: new Date('2026-12-12T10:00:00Z'), timeZone: 'UTC' }));
  assert.match(html, /aria-label="December 2026 calendar"/);
  assert.match(html, /role="columnheader" aria-label="Monday"/);
  assert.match(html, /aria-label="30 November 2026"/);
  assert.match(html, /aria-label="3 January 2027"/);
  assert.equal((html.match(/aria-current="date"/g) ?? []).length, 1);
  assert.match(html, /role="cell" aria-label="12 December 2026" aria-current="date"/);
  assert.match(html, /aria-label="Submit &lt;script&gt; safely, General, Due soon, 15:59"/);
  assert.match(html, /dateTime="2026-12-12T15:59:00Z"|datetime="2026-12-12T15:59:00Z"/);
  assert.doesNotMatch(html, /<script>/);
});

test('an empty calendar retains the month and Today control without an additional empty-state message', () => {
  const html = renderToStaticMarkup(createElement(CalendarMonthView, { narrow: true, onEntrySaved() {}, presentation: 'dialog' }));
  assert.match(html, /role="table"/);
  assert.match(html, /aria-label="Today"/);
  assert.doesNotMatch(html, /No deadlines this month|role="status"/);
  assert.match(html, /aria-label="Selected day"/);
});

test('only the narrow calendar that can be swiped offers a choice of views', () => {
  const render = (swipes: boolean) => renderToStaticMarkup(createElement(CalendarMonthView, { narrow: true, swipeArea: swipes ? { current: null } : undefined, onEntrySaved() {}, presentation: 'dialog' }));
  assert.match(render(true), /aria-label="Calendar view: Month and day"/);
  assert.doesNotMatch(render(false), /aria-label="Calendar view/);
});

test('calendar capture controls name their complete date, including adjacent-month cells', () => {
  const date = new CalendarDate(2026, 12, 1);
  const html = renderToStaticMarkup(createElement(CalendarMonthGrid, { weeks: calendarMonthDays(date, none, 'UTC'), modules: [],
    monthLabel: 'December 2026', today: date, now: new Date('2026-12-01T00:00:00Z'), timeZone: 'UTC', onAdd() {} }));
  assert.equal((html.match(/aria-label="Add task or event on /g) ?? []).length, 35);
  assert.match(html, /aria-label="Add task or event on 8 December 2026"/);
  assert.match(html, /aria-label="Add task or event on 30 November 2026"/);
  assert.match(html, /aria-label="Add task or event on 3 January 2027"/);
  assert.equal((html.match(/aria-haspopup="dialog"/g) ?? []).length, 35);
});

test('calendar tasks offer a named details button with a dialog announcement', () => {
  const date = new CalendarDate(2026, 12, 1);
  const weeks = calendarMonthDays(date, { events: [], tasks: [{ createdAt: 1, record: { schemaVersion: 1, appDataId: 'data', id: 'task',
    title: 'Read chapter', category: 'assignment', moduleId: null, status: 'pending', deadline: createDeadline('2026-12-12', '23:59', 'UTC') } }] }, 'UTC');
  const html = renderToStaticMarkup(createElement(CalendarMonthGrid, { weeks, modules: [], monthLabel: 'December 2026',
    today: date, now: new Date('2026-12-01T00:00:00Z'), timeZone: 'UTC', onOpenEntry() {} }));
  const buttons = html.match(/<button\b[^>]*>/g) ?? [];
  assert.equal(buttons.length, 1);
  assert.match(buttons[0], /aria-label="Read chapter, General, Due, 23:59"/);
  assert.match(buttons[0], /aria-haspopup="dialog"/);
  assert.doesNotMatch(buttons[0], /disabled/);
});

test('calendar days offer complete date names for opening the day, including adjacent dates', () => {
  const date = new CalendarDate(2026, 12, 1);
  const html = renderToStaticMarkup(createElement(CalendarMonthGrid, { weeks: calendarMonthDays(date, none, 'UTC'), modules: [],
    monthLabel: 'December 2026', today: date, now: new Date('2026-12-01T00:00:00Z'), timeZone: 'UTC', layout: 'expanded', onOpenDay() {} }));
  const buttons = html.match(/<button\b[^>]*>/g) ?? [];
  assert.equal(buttons.length, 35);
  assert.match(html, /aria-label="Open 30 November 2026"/);
  assert.match(html, /aria-label="Open 3 January 2027"/);
  assert.ok(buttons.every(button => button.includes('aria-haspopup="dialog"')));
});

test('dates that select a day in place do not announce a dialog', () => {
  const date = new CalendarDate(2026, 12, 1);
  const html = renderToStaticMarkup(createElement(CalendarMonthGrid, { weeks: calendarMonthDays(date, none, 'UTC'), modules: [],
    monthLabel: 'December 2026', today: date, now: new Date('2026-12-01T00:00:00Z'), timeZone: 'UTC', layout: 'compact', onOpenDay() {} }));
  assert.match(html, /aria-label="Open 1 December 2026"/);
  assert.doesNotMatch(html, /aria-haspopup="dialog"/);
});

test('in the week view only the selected week can be reached', () => {
  const date = new CalendarDate(2026, 12, 1), selected = new CalendarDate(2026, 12, 16);
  const render = (layout: 'compact' | 'week') => renderToStaticMarkup(createElement(CalendarMonthGrid, { weeks: calendarMonthDays(date, none, 'UTC'), modules: [],
    monthLabel: 'December 2026', today: date, now: new Date('2026-12-01T00:00:00Z'), timeZone: 'UTC', layout, selected, onOpenDay() {} }));
  const weeks = render('week').match(/<div role="row"(?![^>]*columnheader)[^>]*>.*?(?=<div role="row"|$)/g)!.filter(row => row.includes('role="cell"'));
  const reachable = weeks.filter(row => !/^<div[^>]* inert/.test(row));
  assert.equal(reachable.length, 1);
  assert.match(reachable[0], /aria-label="Open 16 December 2026"/);
  assert.doesNotMatch(render('compact'), / inert/);
});

const dayProps = { date: new CalendarDate(2026, 12, 12), modules: [], now: new Date('2026-12-12T00:00:00Z'), presentation: 'dialog' as const,
  busy: false, status: 'loaded' as const, events: [], onDateChange() {}, onOpenEntry() {}, onAction() {}, onAdd() {}, onClose() {}, onBack() {}, onDetailAction() {} };

test('the day view names its date and exposes task details, actions, day navigation and capture', () => {
  const html = renderToStaticMarkup(createElement(CalendarDayView, { ...dayProps, tasks: [{ createdAt: 1, record: {
    schemaVersion: 1, appDataId: 'data', id: 'task', title: 'Read chapter', category: 'assignment', moduleId: null,
    status: 'done', deadline: createDeadline('2026-12-12', '23:59', 'UTC'),
  } }] }));
  assert.match(html, /Saturday, 12 December 2026/);
  assert.match(html, /<h2>12 Dec 2026<\/h2>/);
  assert.match(html, /aria-label="Tasks and events for Saturday, 12 December 2026" tabindex="0"/);
  assert.match(html, /aria-label="Open Read chapter"/);
  assert.match(html, /aria-label="Actions for Read chapter"/);
  assert.match(html, /aria-label="Previous day"/);
  assert.match(html, /aria-label="Next day"/);
  assert.match(html, />Add<\/span>/);
  assert.match(html, />Close<\/span>/);
  assert.doesNotMatch(html, /Nothing on this day/);
});

test('the day view distinguishes an empty day from loading and unavailable deadlines', () => {
  const render = (status: 'loaded' | 'loading' | 'failed') => renderToStaticMarkup(createElement(CalendarDayView, { ...dayProps, tasks: [], status }));
  assert.match(render('loaded'), /Nothing on this day/);
  assert.match(render('loading'), /role="status">Loading your day/);
  assert.doesNotMatch(render('loading'), /Nothing on this day/);
  assert.doesNotMatch(render('failed'), /Nothing on this day/);
  assert.match(render('failed'), />Close<\/span>/);
});

test('the day view shows an opened task in its place, with a way back to the day', () => {
  for (const inline of [false, true]) {
    const html = renderToStaticMarkup(createElement(CalendarDayView, { ...dayProps, tasks: [], inline, details: { kind: 'task', id: 'task' } }));
    assert.match(html, />Task details<\/h/);
    assert.match(html, /<dd>Read chapter<\/dd>/);
    assert.match(html, />Back to day<\/span>/);
    assert.match(html, />Close<\/span>/);
    assert.doesNotMatch(html, /Nothing on this day|>Add</);
  }
});

test('the day view shows an opened event in its place', () => {
  const html = renderToStaticMarkup(createElement(CalendarDayView, { ...dayProps, tasks: [], details: { kind: 'event', id: 'event' } }));
  assert.match(html, />Event details<\/h/);
  assert.match(html, /<dd>Open day<\/dd>/);
});

test('the day view lists events before tasks, and an event has no status to change', () => {
  const html = renderToStaticMarkup(createElement(CalendarDayView, { ...dayProps, date: new CalendarDate(2026, 6, 12), events: [event('Open day')], tasks: [{ createdAt: 1, record: {
    schemaVersion: 1, appDataId: 'data', id: 'task', title: 'Read chapter', category: 'assignment', moduleId: null, status: 'pending', deadline: createDeadline('2026-06-12', '09:00', 'UTC') } }] }));
  assert.ok(html.indexOf('aria-label="Open Open day"') < html.indexOf('aria-label="Open Read chapter"'));
  assert.match(html, /aria-label="Open Open day"/);
  assert.match(html, /General · Event/);
});

const juneGrid = (events: ReturnType<typeof event>[], layout?: 'expanded') => renderToStaticMarkup(createElement(CalendarMonthGrid, {
  weeks: calendarMonthDays(new CalendarDate(2026, 6, 1), { tasks: [], events }, 'UTC', { capacity: 3 }), modules: [], monthLabel: 'June 2026', today: new CalendarDate(2026, 6, 1),
  now: new Date('2026-06-01T00:00:00Z'), timeZone: 'UTC', layout, onOpenEntry() {}, onOpenDay() {} }));

test('an event is one named button a week, with its module, status and full range', () => {
  const once = juneGrid([event('Camp', '2026-06-14', '14:00', '16:00')]);
  assert.equal((once.match(/<button\b[^>]*aria-label="Camp, General, Upcoming, 12 Jun, 14:00 - 14 Jun, 16:00"/g) ?? []).length, 1);
  const twoWeeks = juneGrid([event('Camp', '2026-06-16')]);
  assert.equal((twoWeeks.match(/<button\b[^>]*aria-label="Camp, General, Upcoming, 12 - 16 Jun"/g) ?? []).length, 2);
});

test('a day with more entries than fit offers a button for the rest', () => {
  for (const layout of [undefined, 'expanded'] as const) {
    assert.match(juneGrid(['a', 'b', 'c', 'd', 'e'].map(id => event(id)), layout), /<button\b[^>]*aria-label="3 more on 12 June 2026"[^>]*>\+3 more</);
    assert.match(juneGrid(['a', 'b', 'c', 'd'].map(id => event(id)), layout), /aria-label="2 more on 12 June 2026"/);
    assert.doesNotMatch(juneGrid(['a', 'b', 'c'].map(id => event(id)), layout), / more on /);
  }
});

test('inline day content offers capture without a modal Close action', () => {
  const html = renderToStaticMarkup(createElement(CalendarDayView, { ...dayProps, tasks: [], inline: true }));
  assert.match(html, /aria-label="Selected day"/);
  assert.match(html, /<h3[^>]*aria-label="Saturday, 12 December 2026"/);
  assert.match(html, />12<\/span>/);
  assert.match(html, />Saturday<\/span>/);
  assert.match(html, />Add<\/span>/);
  assert.doesNotMatch(html, />Close<\/span>|aria-label="Previous day"/);
});

test('the day behind the expanded month cannot be reached', () => {
  const render = (isInert: boolean) => renderToStaticMarkup(createElement(CalendarDayView, { ...dayProps, tasks: [], inline: true, isInert }));
  assert.match(render(true), /<section[^>]* inert[^>]*aria-label="Selected day"|<section[^>]*aria-label="Selected day"[^>]* inert/);
  assert.doesNotMatch(render(false), / inert/);
});

test('the calendar view selector announces its current state and offers a listbox', () => {
  for (const [layout, label] of [['expanded', 'Expanded month'], ['compact', 'Month and day'], ['week', 'Week and day']] as const) {
    const html = renderToStaticMarkup(createElement(CalendarViewSelect, { layout, onChange() {} }));
    assert.ok(html.includes(`aria-label="Calendar view: ${label}"`));
    assert.match(html, /aria-haspopup="listbox"/);
    assert.doesNotMatch(html, /role="slider"/);
  }
});
