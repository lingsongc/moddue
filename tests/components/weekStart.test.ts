import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CalendarDate } from '@internationalized/date';
import { calendarMonthDays } from '../../src/shared/features/calendar/calendarMonth';
import { setWeekStart, useWeekStart } from '../../src/shared/shell/weekStartPreference';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  return url.endsWith('.css') ? { format: 'module', source: 'export default {}', shortCircuit: true } : nextLoad(url, context);
} });
const { CalendarMonthGrid } = await import('../../src/shared/features/calendar/components/CalendarMonthGrid');
cssHook.deregister();

const saved = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); }, removeItem: (key: string) => { saved.delete(key); },
} });
const shown = () => renderToStaticMarkup(createElement(function Shown() { return useWeekStart(); }));

test('weeks start on Monday until Sunday is chosen, and an unknown saved value means Monday', () => {
  assert.equal(shown(), 'mon');
  setWeekStart('sun');
  assert.equal(shown(), 'sun');
  setWeekStart('mon');
  assert.equal(shown(), 'mon');
  saved.set('moddue-week-start', 'wed');
  assert.equal(shown(), 'mon');
});

test('a choice still applies when storage is refused', () => {
  const working = globalThis.localStorage;
  const refuse = () => { throw new Error('refused'); };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: refuse, setItem: refuse, removeItem: refuse } });
  setWeekStart('sun');
  assert.equal(shown(), 'sun');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: working });
});

test('the month grid starts its headings and dates on the chosen day', () => {
  const february = new CalendarDate(2026, 2, 1);
  const render = (weekStart: 'mon' | 'sun') => renderToStaticMarkup(createElement(CalendarMonthGrid, {
    weeks: calendarMonthDays(february, { tasks: [], events: [] }, 'UTC', { weekStart }), modules: [], monthLabel: 'February 2026',
    today: february, now: new Date('2026-02-01T00:00:00Z'), timeZone: 'UTC' }));
  const headings = (html: string) => [...html.matchAll(/role="columnheader" aria-label="(\w+)"/g)].map(([, day]) => day);
  assert.deepEqual([headings(render('mon'))[0], headings(render('mon')).at(-1)], ['Monday', 'Sunday']);
  assert.deepEqual([headings(render('sun'))[0], headings(render('sun')).at(-1)], ['Sunday', 'Saturday']);
  assert.match(render('sun'), /role="cell" aria-label="1 February 2026"/);
  assert.doesNotMatch(render('sun'), /January/);
});
