import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { registerHooks } from 'node:module';
import { CalendarDate, getLocalTimeZone } from '@internationalized/date';
import { I18nProvider } from 'react-aria-components';
import type { EditableEvent } from '../../src/shared/features/events/data-access/eventRepository';
import { createEventWhen } from '../../src/shared/features/events/domain/event';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('.css')) return { format: 'module', source: 'export default {}', shortCircuit: true };
  return nextLoad(url, context);
} });
const { EntryForm } = await import('../../src/shared/features/entries/components/EntryForm');
cssHook.deregister();

type Props = Parameters<typeof EntryForm>[0];
const render = (props: Omit<Props, 'onSaved'>) => renderToStaticMarkup(createElement(I18nProvider, { locale: 'en-GB',
  children: createElement(EntryForm, { onSaved() {}, ...props }) }));
// Every filled-in date or time part, in the order shown.
const values = (html: string) => (html.match(/<[^>]+role="spinbutton"[^>]*>/g) ?? [])
  .map(segment => [/aria-label="(\w+)/.exec(segment)?.[1], /aria-valuenow="(\d+)"/.exec(segment)?.[1]].join(' ').trim());

// The Type field's accessible button text, or null when the form has no Type field.
const type = (html: string) => {
  const label = /<span[^>]*id="([^"]+)"[^>]*>Type<\/span>/.exec(html)?.[1];
  const button = label && (html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).find(candidate => candidate.includes(label));
  return button ? button.replace(/<[^>]*>/g, '') : null;
};

test('adding shows the chosen type, with Event for an event', () => {
  const task = render({ kind: 'task', onKindChange() {} });
  assert.match(task, /aria-label="Create task"/);
  assert.equal(type(task), 'Assignment');
  const event = render({ kind: 'event', onKindChange() {} });
  assert.match(event, /aria-label="Create event"/);
  assert.equal(type(event), 'Event');
});

test('editing an event keeps its kind and fills in what was entered', () => {
  const item: EditableEvent = { createdAt: 1, deleted: false, context: new Uint8Array([1]), record: { schemaVersion: 1, appDataId: 'data', id: 'event',
    title: 'Party', moduleId: null, description: 'Bring cake',
    when: createEventWhen({ startDate: '2026-06-12', endDate: '2026-06-12', startTime: '22:00', endTime: '00:00' }, getLocalTimeZone()) } };
  const html = render({ kind: 'event', editing: { kind: 'event', item }, onKindChange() {} });
  assert.equal(type(html), null);
  assert.match(html, /aria-label="Edit event"/);
  assert.match(html, /value="Party"/);
  assert.match(html, /Bring cake/);
  assert.match(html, /type="checkbox"[^>]*checked/);
  assert.deepEqual(values(html), ['day 12', 'month 6', 'year 2026', 'day 12', 'month 6', 'year 2026', 'hour 22', 'minute 0', 'hour 0', 'minute 0']);
});

test('a calendar date fills both ends of a new event, whose times stay hidden until they are turned on', () => {
  const html = render({ kind: 'event', initialDate: new CalendarDate(2026, 12, 8) });
  assert.deepEqual(values(html), ['day 8', 'month 12', 'year 2026', 'day 8', 'month 12', 'year 2026']);
  assert.match(html, /Set start and end times/);
  assert.doesNotMatch(html, /type="checkbox"[^>]*checked/);
});
