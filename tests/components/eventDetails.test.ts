import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { registerHooks } from 'node:module';
import type { EventRecord } from '../../src/shared/features/events/domain/event';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('.css')) return { format: 'module', source: 'export default {}', shortCircuit: true };
  if (url.endsWith('/useTaskList.ts')) return { format: 'module', shortCircuit: true,
    source: `export function useTaskDetails() { throw new Error('Read an event as a task'); }
      export function useEventDetails(id) { return { query: { status: 'loaded', value: { deleted: id === 'deleted', record: {
        id, title: 'Hackathon', moduleId: null, description: id === 'plain' ? null : 'Bring <b>snacks</b>',
        when: { allDay: true, startDate: '2020-06-12', endDate: '2020-06-14' }
      } } }, retry() {} }; }` };
  if (url.endsWith('/LinkedFiles.tsx')) return { format: 'module', shortCircuit: true,
    source: `import { createElement } from 'react'; export function LinkedFiles({ source }) { return createElement('section', { 'aria-label': 'Files of ' + source.type + ' ' + source.id }); }` };
  if (url.endsWith('/DialogOrSheet.tsx')) return { format: 'module', shortCircuit: true,
    source: `import { createElement } from 'react'; export function DialogOrSheet({title, children, footer}) {
      return createElement('section', null, createElement('h2', null, title), children, footer); }` };
  if (url.endsWith('/ActionMenu.tsx')) return { format: 'module', shortCircuit: true,
    source: `import { createElement } from 'react'; export function ActionMenu({ triggerLabel, items }) {
      return createElement('div', null, createElement('button', { 'aria-label': triggerLabel }),
        items.map(item => createElement('span', { key: item.id, role: 'menuitem' }, item.label))); }` };
  return nextLoad(url, context);
} });
const { EventRow } = await import('../../src/shared/features/events/components/EventRow');
const { EventDetails } = await import('../../src/shared/features/events/components/EventDetails');
cssHook.deregister();

const text = (html: string) => html.replace(/<[^>]*>/g, '');
const details = (eventId: string) => renderToStaticMarkup(createElement(EventDetails, { eventId, modules: [], presentation: 'dialog',
  busy: false, failure: null, onClose() {}, onAction() {} }));

test('an event row gives its module, its kind and its dates with the status in words', () => {
  const event: EventRecord = { schemaVersion: 1, appDataId: 'data', id: 'event', title: 'Open <day>', moduleId: null,
    when: { allDay: true, startDate: '2026-06-12', endDate: '2026-06-12' } };
  const html = renderToStaticMarkup(createElement(EventRow, { event, moduleLabel: 'General', moduleColour: null,
    now: new Date('2026-06-01T04:00:00Z'), onOpen() {}, onAction() {} }));
  assert.match(text(html), /General · Event/);
  assert.match(text(html), /12 Jun/);
  assert.equal((text(html).match(/Upcoming/g) ?? []).length, 1);
  assert.match(html, /aria-label="Open Open &lt;day&gt;"/);
  assert.match(html, /aria-label="Actions for Open &lt;day&gt;"/);
});

test('an event can be edited or deleted but has no status to move to', () => {
  const event: EventRecord = { schemaVersion: 1, appDataId: 'data', id: 'event', title: 'Camp', moduleId: null,
    when: { allDay: true, startDate: '2026-06-12', endDate: '2026-06-12' } };
  const html = renderToStaticMarkup(createElement(EventRow, { event, moduleLabel: 'General', moduleColour: null, now: new Date(), onOpen() {}, onAction() {} }));
  assert.deepEqual([...html.matchAll(/role="menuitem">([^<]*)</g)].map(([, label]) => label), ['Edit', 'Delete']);
});

test('event details show the dates, the automatic status as text and the description', () => {
  const html = details('event');
  assert.match(html, /<h2>Event details<\/h2>/);
  for (const [label, value] of [['Title', 'Hackathon'], ['Class', 'General'], ['When', '12 - 14 Jun 2020'], ['Status', 'Ended'], ['Description', 'Bring &lt;b&gt;snacks&lt;/b&gt;']]) {
    assert.match(html, new RegExp(`<dt>${label}</dt><dd[^>]*>${value}</dd>`));
  }
  assert.doesNotMatch(html, /role="radio"/);
  for (const action of ['Delete', 'Edit', 'Close']) assert.match(html, new RegExp(`>${action}</span>`));
  assert.doesNotMatch(details('plain'), /Description/);
});

test('a deleted event says so and can only be closed', () => {
  const html = details('deleted');
  assert.match(html, /This event was deleted\./);
  assert.doesNotMatch(html, />Edit<\/span>|>Delete<\/span>|Hackathon/);
  assert.match(html, />Close<\/span>/);
});

test('event details show the event’s Files section after the description', () => {
  assert.match(details('event'), /<dt>Description<\/dt>[\s\S]*aria-label="Files of event event"/);
});
