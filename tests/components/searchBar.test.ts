import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const hook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: 'export default {}' };
  return nextLoad(url, context);
} });
const { SearchBar } = await import('../../src/shared/components/Fields/SearchBar');
hook.deregister();

const render = (value: string) => renderToStaticMarkup(createElement(SearchBar, { placeholder: 'Search files', value, onChange() {} }));

test('a search bar is a search box named by its placeholder, with no visible label', () => {
  const html = render('');
  const input = html.match(/<input[^>]*>/)?.[0] ?? '';
  assert.match(input, /type="search"/);
  assert.match(input, /aria-label="Search files"/);
  assert.match(input, /placeholder="Search files"/);
  assert.doesNotMatch(html, /<label/);
});

test('a search bar offers Clear search only once something is typed', () => {
  assert.doesNotMatch(render(''), /aria-label="Clear search"/);
  assert.match(render('notes'), /<button[^>]*aria-label="Clear search"/);
});
