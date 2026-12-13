import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { registerHooks } from 'node:module';
import { CalendarDate } from '@internationalized/date';
import { calendarMonthDays } from '../../src/shared/features/calendar/calendarMonth';
import { createDeadline } from '../../src/shared/features/tasks/domain/task';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('.css')) return { format: 'module', source: 'export default {}', shortCircuit: true };
  if (url.endsWith('/DialogOrSheet.tsx')) return { format: 'module', shortCircuit: true,
    source: `import { createElement } from 'react'; export function DialogOrSheet({title, children, footer}) {
      return createElement('section', null, createElement('h2', null, title), children, footer); }` };
  if (url.endsWith('/useTaskList.ts')) return { format: 'module',
    source: 'export function useTaskList() { return { query: { status: "loaded", value: { tasks: [], modules: [] } }, retry() {} }; } export function useTaskDetails() { return { query: { status: "loading" }, retry() {} }; }', shortCircuit: true };
  return nextLoad(url, context);
} });
const { CalendarMonthGrid } = await import('../../src/shared/features/calendar/components/CalendarMonthGrid');
const { CalendarMonthView } = await import('../../src/shared/features/calendar/components/CalendarMonthView');
const { CalendarDayView } = await import('../../src/shared/features/calendar/components/CalendarDayView');
const { CalendarViewSelect } = await import('../../src/shared/features/calendar/components/CalendarViewSelect');
cssHook.deregister();

test('calendar dates and deadlines expose full accessible names and the viewer-local time', () => {
  const date = new CalendarDate(2026, 12, 1);
  const weeks = calendarMonthDays(date, [{ createdAt: 1, record: { schemaVersion: 1, appDataId: 'data', id: 'task',
    title: 'Submit <script> safely', category: 'admin', moduleId: null, status: 'pending', deadline: createDeadline('2026-12-12', '23:59', 'Asia/Singapore') } }], 'UTC');
  const html = renderToStaticMarkup(createElement(CalendarMonthGrid, { weeks, modules: [], monthLabel: 'December 2026',
    today: new CalendarDate(2026, 12, 12), now: new Date('2026-12-12T10:00:00Z'), timeZone: 'UTC' }));
  assert.match(html, /aria-label="December 2026 deadlines"/);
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
  const html = renderToStaticMarkup(createElement(CalendarMonthView, { narrow: true, onTaskSaved() {}, presentation: 'dialog' }));
  assert.match(html, /role="table"/);
  assert.match(html, /aria-label="Today"/);
  assert.doesNotMatch(html, /No deadlines this month|role="status"/);
  assert.match(html, /aria-label="Selected day"/);
});

test('only the narrow calendar with swipe navigation offers a choice of views', () => {
  const render = (swipeNavigation: boolean) => renderToStaticMarkup(createElement(CalendarMonthView, { narrow: true, swipeNavigation, onTaskSaved() {}, presentation: 'dialog' }));
  assert.match(render(true), /aria-label="Calendar view: Month and day"/);
  assert.doesNotMatch(render(false), /aria-label="Calendar view/);
});

test('calendar capture controls name their complete date, including adjacent-month cells', () => {
  const date = new CalendarDate(2026, 12, 1);
  const html = renderToStaticMarkup(createElement(CalendarMonthGrid, { weeks: calendarMonthDays(date, [], 'UTC'), modules: [],
    monthLabel: 'December 2026', today: date, now: new Date('2026-12-01T00:00:00Z'), timeZone: 'UTC', onAddTask() {} }));
  assert.equal((html.match(/aria-label="Add task on /g) ?? []).length, 35);
  assert.match(html, /aria-label="Add task on 8 December 2026"/);
  assert.match(html, /aria-label="Add task on 30 November 2026"/);
  assert.match(html, /aria-label="Add task on 3 January 2027"/);
  assert.equal((html.match(/aria-haspopup="dialog"/g) ?? []).length, 35);
});

test('calendar tasks offer a named details button with a dialog announcement', () => {
  const date = new CalendarDate(2026, 12, 1);
  const weeks = calendarMonthDays(date, [{ createdAt: 1, record: { schemaVersion: 1, appDataId: 'data', id: 'task',
    title: 'Read chapter', category: 'assignment', moduleId: null, status: 'pending', deadline: createDeadline('2026-12-12', '23:59', 'UTC') } }], 'UTC');
  const html = renderToStaticMarkup(createElement(CalendarMonthGrid, { weeks, modules: [], monthLabel: 'December 2026',
    today: date, now: new Date('2026-12-01T00:00:00Z'), timeZone: 'UTC', onOpenTask() {} }));
  const buttons = html.match(/<button\b[^>]*>/g) ?? [];
  assert.equal(buttons.length, 1);
  assert.match(buttons[0], /aria-label="Read chapter, General, Due, 23:59"/);
  assert.match(buttons[0], /aria-haspopup="dialog"/);
  assert.doesNotMatch(buttons[0], /disabled/);
});

test('calendar days offer complete date names for opening the day, including adjacent dates', () => {
  const date = new CalendarDate(2026, 12, 1);
  const html = renderToStaticMarkup(createElement(CalendarMonthGrid, { weeks: calendarMonthDays(date, [], 'UTC'), modules: [],
    monthLabel: 'December 2026', today: date, now: new Date('2026-12-01T00:00:00Z'), timeZone: 'UTC', onOpenDay() {} }));
  const buttons = html.match(/<button\b[^>]*>/g) ?? [];
  assert.equal(buttons.length, 35);
  assert.match(html, /aria-label="Open 30 November 2026"/);
  assert.match(html, /aria-label="Open 3 January 2027"/);
  assert.ok(buttons.every(button => button.includes('aria-haspopup="dialog"')));
});

const dayProps = { date: new CalendarDate(2026, 12, 12), modules: [], presentation: 'dialog' as const,
  busy: false, status: 'loaded' as const, onDateChange() {}, onOpenTask() {}, onAction() {}, onAddTask() {}, onClose() {} };

test('the day view names its date and exposes task details, actions, day navigation and capture', () => {
  const html = renderToStaticMarkup(createElement(CalendarDayView, { ...dayProps, tasks: [{ createdAt: 1, record: {
    schemaVersion: 1, appDataId: 'data', id: 'task', title: 'Read chapter', category: 'assignment', moduleId: null,
    status: 'done', deadline: createDeadline('2026-12-12', '23:59', 'UTC'),
  } }] }));
  assert.match(html, /Saturday, 12 December 2026/);
  assert.match(html, /aria-label="Tasks for Saturday, 12 December 2026" tabindex="0"/);
  assert.match(html, /aria-label="Open Read chapter"/);
  assert.match(html, /aria-label="Actions for Read chapter"/);
  assert.match(html, /aria-label="Previous day"/);
  assert.match(html, /aria-label="Next day"/);
  assert.match(html, />Add task<\/span>/);
  assert.match(html, />Close<\/span>/);
  assert.doesNotMatch(html, /No deadlines for this day/);
});

test('the day view distinguishes an empty day from loading and unavailable deadlines', () => {
  const render = (status: 'loaded' | 'loading' | 'failed') => renderToStaticMarkup(createElement(CalendarDayView, { ...dayProps, tasks: [], status }));
  assert.match(render('loaded'), /No deadlines for this day/);
  assert.match(render('loading'), /role="status">Loading deadlines/);
  assert.doesNotMatch(render('loading'), /No deadlines for this day/);
  assert.doesNotMatch(render('failed'), /No deadlines for this day/);
  assert.match(render('failed'), />Close<\/span>/);
});

test('inline day content offers capture without a modal Close action', () => {
  const html = renderToStaticMarkup(createElement(CalendarDayView, { ...dayProps, tasks: [], inline: true }));
  assert.match(html, /aria-label="Selected day"/);
  assert.match(html, />Add task<\/span>/);
  assert.doesNotMatch(html, />Close<\/span>|aria-label="Previous day"/);
});

test('the calendar view selector announces its current state and offers a listbox', () => {
  for (const [layout, label] of [['expanded', 'Expanded month'], ['compact', 'Month and day'], ['week', 'Week and day']] as const) {
    const html = renderToStaticMarkup(createElement(CalendarViewSelect, { layout, onChange() {} }));
    assert.ok(html.includes(`aria-label="Calendar view: ${label}"`));
    assert.match(html, /aria-haspopup="listbox"/);
    assert.doesNotMatch(html, /role="slider"/);
  }
});
