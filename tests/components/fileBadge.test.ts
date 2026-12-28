import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';

const hook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: 'export default {}' };
  if (url.endsWith('/attachmentStore.ts')) return { format: 'module', shortCircuit: true, source: 'export const attachmentRepository = {}, attachmentContents = {}, transferProgress = {}, contentCache = {};' };
  return nextLoad(url, context);
} });
const { FileBadge } = await import('../../src/shared/features/files/components/FileBadge');
hook.deregister();

const saved = { attachment: { id: 'f', filename: 'New name.pdf', mimeType: 'application/pdf' } } as ListedFile;
const render = (file: ListedFile | 'loading' | 'missing', canRemove = true) => renderToStaticMarkup(createElement(FileBadge,
  { name: 'Old name.pdf', file, onOpen() {}, onDownload() {}, onRemove: canRemove ? () => {} : undefined }));

test('a badge shows the file’s current name and opens it', () => {
  const html = render(saved);
  assert.match(html, /aria-label="Open New name\.pdf"/);
  assert.match(html, /aria-label="Actions for New name\.pdf"/);
  assert.doesNotMatch(html, /Old name/);
});

test('a badge whose file can’t be found keeps its name, says so and can still be removed', () => {
  assert.match(render('missing'), /aria-label="Old name\.pdf, file unavailable"/);
  assert.match(render('missing'), /Actions for Old name\.pdf/);
  assert.doesNotMatch(render('missing', false), /Actions for/);
  assert.doesNotMatch(render('loading'), /unavailable/);
});
