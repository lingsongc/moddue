import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDeadline, type TaskRecord } from '../../src/shared/features/tasks/domain/task';
import { academicWeeks } from '../../src/shared/features/timetable/academicWeeks';
import type { ModuleDraft, SessionDraft } from '../../src/shared/features/timetable/timetableDraft';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  return url.endsWith('.css') ? { format: 'module', source: 'export default {}', shortCircuit: true } : nextLoad(url, context);
} });
const { WeekHeader } = await import('../../src/shared/features/timetable/components/WeekHeader/WeekHeader');
const { TimetableViews } = await import('../../src/shared/features/timetable/components/TimetableViews');
const { ClassFieldsBody } = await import('../../src/shared/features/timetable/components/ClassFieldsBody');
cssHook.deregister();

// Two teaching weeks then a recess week, all in the past, so the timetable opens on the recess week.
const calendar = { teachingPeriod: { start: '2020-01-06', end: '2020-01-26' }, specialWeeks: [{ kind: 'recess' as const, start: '2020-01-20', end: '2020-01-26' }] };
const weeks = academicWeeks(calendar);
const modules: ModuleDraft[] = [{ id: 'module', code: 'CS1010', title: '', colour: 'sky' }];
const sessions: SessionDraft[] = [{ id: 'lecture', moduleId: 'module', day: 'monday', start: 600, end: 720, location: 'LT19', type: 'Lecture', group: '' }];
const exam: TaskRecord = { schemaVersion: 1, appDataId: 'data', id: 'exam', title: 'Midterm', moduleId: 'module', category: 'exam', status: 'pending',
  start: createDeadline('2020-01-22', '09:00', 'Asia/Singapore'), deadline: createDeadline('2020-01-22', '11:00', 'Asia/Singapore') };
const controls = (index: number) => ({
  week: weeks[index], weeks, todayWeek: weeks[2], canGoBack: index > 0, canGoForward: index < weeks.length - 1, onPrevious() {}, onNext() {}, onToday() {},
});
const button = (html: string, label: string) => html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? null;
const views = (exams: TaskRecord[] = []) => renderToStaticMarkup(createElement(TimetableViews,
  { calendar, modules, sessions, timezone: 'Asia/Singapore', exams, onSelectClass() {} }));

test('the week bar names the viewed week with its dates, and its arrows stop at the first week', () => {
  const html = renderToStaticMarkup(createElement(WeekHeader, { view: 'current', onViewChange() {}, weekControls: controls(0) }));
  assert.match(html, /<h2[^>]*>Week 1<\/h2>/);
  assert.match(html, /6 Jan – 12 Jan/);
  assert.match(button(html, 'Previous week')!, /disabled/);
  assert.doesNotMatch(button(html, 'Next week')!, /disabled/);
  assert.match(button(html, 'Today')!, />RC</);
});

test('the Overall view shows every week and has no week arrows', () => {
  const html = renderToStaticMarkup(createElement(WeekHeader, { view: 'overall', onViewChange() {}, weekControls: controls(1) }));
  assert.match(html, /<h2[^>]*>Overall<\/h2>/);
  assert.match(html, /All weeks/);
  assert.equal(button(html, 'Previous week'), null);
});

test('a recess week without exams says there is no timetable, and its exams are shown instead of classes', () => {
  assert.match(views(), /No timetable during Recess/);
  const withExam = views([exam]);
  assert.doesNotMatch(withExam, /No timetable during Recess/);
  assert.match(withExam, /Exam/);
  assert.doesNotMatch(withExam, /LT19/);
});

test('selected weeks beyond the Handbook\'s teaching weeks stay choosable', () => {
  const value: SessionDraft = { ...sessions[0], weeks: { kind: 'selected', weeks: [12, 14] } };
  const html = renderToStaticMarkup(createElement(ClassFieldsBody, { value, classTypes: ['Lecture'], weekCount: 13, onChange() {} }));
  assert.match(html, />14</);
  assert.doesNotMatch(html, />15</);
});
