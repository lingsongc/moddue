import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  return url.endsWith('.css') ? { format: 'module', source: 'export default {}', shortCircuit: true } : nextLoad(url, context);
} });
const { ModuleSection } = await import('../../src/shared/features/timetable/components/ModuleSection');
cssHook.deregister();

const classes = [
  { id: 'a', moduleId: 'm', day: 'monday', start: 600, end: 720, location: 'COM1', type: 'Lecture', group: '1' },
  { id: 'b', moduleId: 'm', day: 'wednesday', start: 840, end: 900, location: '', type: 'Tutorial', group: '' },
];
const render = (expanded: boolean, openClassId: string | null = null, classList = classes) => renderToStaticMarkup(createElement(ModuleSection, {
  module: { id: 'm', code: 'CS2030S', title: 'Programming Methodology II', colour: 'sky' }, index: 0, classes: classList, expanded, usesCodes: true, classTypes: ['Lecture', 'Tutorial'], weekCount: 13,
  error: null, newClassId: null, openClassId, onToggleClass() {}, saving: false, toggleRef: null, onToggle() {}, onRemove() {}, onChange() {}, onDone() {},
  onAddClass() {}, onChangeClass() {}, onRemoveClass() {},
}));
const buttons = (html: string) => [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].map(([, attributes, content]) => ({
  name: attributes.match(/aria-label="([^"]*)"/)?.[1] ?? content.replace(/<[^>]*>/g, ''), expanded: attributes.match(/aria-expanded="(\w+)"/)?.[1] }));

test('a module header names the module, its number of classes and whether it is open', () => {
  for (const expanded of [false, true]) {
    const header = buttons(render(expanded)).find(button => button.name.startsWith('CS2030S'));
    assert.match(header!.name, /2 classes/);
    assert.equal(header!.expanded, String(expanded));
  }
});

test('a class header names its day, time and type, open or closed', () => {
  for (const openClass of [null, 'a']) {
    const header = buttons(render(true, openClass)).find(button => button.name.startsWith('Mon'))!;
    for (const part of ['10:00', '12:00', 'Lecture']) assert.ok(header.name.includes(part));
    assert.equal(header.expanded, String(openClass === 'a'));
  }
});

// Without an open Handbook, a module is worded as a class.
test('modules and classes can be removed only while open, by a button that names what it removes', () => {
  const removals = (html: string) => buttons(html).map(button => button.name).filter(name => /^(Delete|Remove)/.test(name));
  assert.deepEqual(removals(render(false)), []);
  assert.deepEqual(removals(render(true)), ['Delete class CS2030S']);
  assert.deepEqual(removals(render(true, 'b')), ['Remove class 2', 'Delete class CS2030S']);
});

test('a class in selected weeks offers the Handbook\'s weeks to choose from, with its chosen weeks pressed', () => {
  const selected = [{ ...classes[0], weeks: { kind: 'selected' as const, weeks: [3, 5] } }];
  const html = render(true, 'a', selected);
  const group = html.slice(html.indexOf('aria-label="Weeks"'));
  const weeks = [...group.matchAll(/<button\b[^>]*aria-pressed="(\w+)"[^>]*>(.*?)<\/button>/gs)].map(([, pressed, content]) => [content.replace(/<[^>]*>/g, ''), pressed]);
  assert.equal(weeks.length, 13);
  assert.deepEqual(weeks.filter(([, pressed]) => pressed === 'true').map(([week]) => week), ['3', '5']);
  assert.ok(!render(true, 'a').includes('aria-label="Weeks"'));
});
