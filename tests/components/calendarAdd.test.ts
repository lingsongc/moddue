import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CalendarDate } from '@internationalized/date';
import { requestedEntryDate } from '../../src/shared/shell/navigation';

const presses = new Map<string, () => void>();
Object.assign(globalThis, { calendarPresses: presses });
const hook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('.css')) return { format: 'module', source: 'export default {}', shortCircuit: true };
  if (url.endsWith('/Button.tsx')) return { format: 'module', shortCircuit: true,
    source: 'export function Button(props) { globalThis.calendarPresses.set(props["aria-label"], props.onPress); return null; }' };
  if (url.endsWith('/useTaskList.ts')) return { format: 'module', shortCircuit: true,
    source: 'export function useTaskList() { return { query: { status: "loaded", value: { tasks: [], events: [], modules: [] } }, retry() {} }; } export function useTaskDetails() {} export function useEntryDetails() {} export function useEventDetails() {}' };
  return nextLoad(url, context);
} });
const { CalendarMonthView } = await import('../../src/shared/features/calendar/components/CalendarMonthView');
hook.deregister();

const place = { month: new CalendarDate(2027, 3, 1), selected: new CalendarDate(2027, 3, 9), layout: 'week' as const };

test('a calendar can reopen on the month, date and view it was left on', () => {
  const html = renderToStaticMarkup(createElement(CalendarMonthView, { narrow: true, swipeArea: { current: null }, onEntrySaved() {}, presentation: 'sheet', initialPlace: place }));
  assert.match(html, /aria-label="March 2027 calendar"/);
  assert.match(html, /aria-label="Tuesday, 9 March 2027"/);
  assert.match(html, /aria-label="Calendar view: Week and day"/);
});

test('a view with its own Add page is asked to open it for the chosen date', () => {
  const asked: string[] = [];
  const render = (narrow: boolean) => renderToStaticMarkup(createElement(CalendarMonthView, { narrow, onEntrySaved() {}, presentation: 'sheet', initialPlace: place,
    onAdd: (date: CalendarDate) => asked.push(date.toString()) }));
  render(true);
  presses.get('Add task or event')!();
  render(false);
  presses.get('Add task or event on 31 March 2027')!();
  assert.deepEqual(asked, ['2027-03-09', '2027-03-31']);
});

test('the Add page uses only a real date from the history entry', () => {
  const requested = (state: unknown) => {
    Object.defineProperty(globalThis, 'history', { configurable: true, value: { state } });
    return requestedEntryDate()?.toString();
  };
  assert.equal(requested({ openedInApp: true, date: '2027-03-09' }), '2027-03-09');
  for (const state of [null, {}, { date: 20270309 }, { date: '2027-02-30' }, { date: 'soon' }]) assert.equal(requested(state), undefined);
});
