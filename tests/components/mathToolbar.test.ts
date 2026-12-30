import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { MathSession } from '../../src/shared/features/notes/editor/noteEditing';

const hook = registerHooks({ load: (url, context, nextLoad) => url.endsWith('.css')
  ? { format: 'module', shortCircuit: true, source: 'export default {}' } : nextLoad(url, context) });
const { MathToolbar } = await import('../../src/shared/features/notes/components/MathToolbar');
hook.deregister();

const render = (session: Partial<MathSession>) => renderToStaticMarkup(createElement(MathToolbar, { math: session as MathSession }));
const selected = (html: string, name: string) => [...html.matchAll(/<div[^>]*role="tab"[^>]*>.*?<\/div>(?=<div[^>]*role="tab"|<\/div>)/gs)]
  .find(([tab]) => tab.replace(/<[^>]*>/g, '') === name)?.[0].match(/aria-selected="(\w+)"/)?.[1];

test('the math toolbar names its groups as tabs and shows the chosen group’s tools', () => {
  const html = render({ block: false, inlineOnly: false });
  const tabs = [...html.matchAll(/<div[^>]*role="tab"[^>]*>.*?<\/div>(?=<div[^>]*role="tab"|<\/div>)/gs)]
    .map(([tab]) => `${/aria-label="([^"]+)"/.exec(tab)?.[1] ?? tab.replace(/<[^>]*>/g, '')} ${/aria-selected="(\w+)"/.exec(tab)?.[1]}`);
  assert.deepEqual(tabs, ['Basic true', 'Functions and calculus false', 'Trig and geometry false', 'Greek and vectors false', 'Inline true', 'Block false']);
  assert.match(html, /aria-label="Fraction"/);
  assert.doesNotMatch(html, /aria-label="Sine"/);
  assert.match(html, /aria-label="Edit as LaTeX"/);
});

test('the math toolbar shows whether the equation is in the text or its own block, where it can be either', () => {
  const block = render({ block: true, inlineOnly: false });
  assert.deepEqual([selected(block, 'Inline'), selected(block, 'Block')], ['false', 'true']);
  const inline = render({ block: false, inlineOnly: false });
  assert.deepEqual([selected(inline, 'Inline'), selected(inline, 'Block')], ['true', 'false']);
  const cell = render({ block: false, inlineOnly: true });
  assert.deepEqual([selected(cell, 'Inline'), selected(cell, 'Block')], ['true', 'false']);
  assert.match(cell, /aria-disabled="true"[^>]*><span>Block</);
});
