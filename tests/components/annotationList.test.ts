import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { groupAnnotations } from '../../src/shared/features/pdf/annotationGroups';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import { samples } from '../helpers/annotations';

const hook = registerHooks({ load: (url, context, nextLoad) => url.endsWith('.css')
  ? { format: 'module', shortCircuit: true, source: 'export default {}' } : nextLoad(url, context) });
const { AnnotationList } = await import('../../src/shared/features/pdf/components/AnnotationList');
hook.deregister();

const nothing = () => {};
const render = (records: AnnotationRecord[], words: Record<string, string> = {}) => renderToStaticMarkup(createElement(AnnotationList, { records, words: new Map(Object.entries(words)), isDisabled: false, onGoTo: nothing, onEdit: nothing, onDelete: nothing }));
const comment = (id: string, page: number, point: [number, number]): AnnotationRecord => ({ ...samples.comment, id, page, geometry: { point } });

test('annotations are listed by page and down each page, then across', () => {
  const groups = groupAnnotations([comment('d', 2, [0, 5]), comment('c', 0, [10, 90]), comment('b', 0, [50, 20]), comment('a', 0, [10, 20])]);
  assert.deepEqual(groups.map(({ page, annotations }) => [page, annotations.map(({ id }) => id)]), [[0, ['a', 'b', 'c']], [2, ['d']]]);
});

test('a drawing is placed by what is left of it, where it was moved to', () => {
  // Its last stroke, at 60 down the page, is all that is left, moved up to 30.
  const drawing = { ...samples.pen, geometry: { dx: 0, dy: -30, erased: [0, 1] } };
  assert.deepEqual(groupAnnotations([comment('below', 0, [0, 31]), drawing, comment('above', 0, [0, 29])])[0].annotations.map(({ id }) => id), ['above', 'pen', 'below']);
});

test('each annotation is named by its kind and text, under its page', () => {
  const html = render([samples.highlight, samples.comment, { ...samples.textBox, page: 1 }]);
  assert.deepEqual([...html.matchAll(/<h2[^>]*>([^<]+)</g)].map(([, title]) => title), ['Page 1', 'Page 2']);
  for (const name of ['Highlight', 'Comment: Check this', 'Text box: Answer']) {
    assert.ok(html.includes(`>${name}<`), name);
    assert.ok(html.includes(`aria-label="Actions for ${name}"`), name);
  }
});

test('marked text is named by its words', () => {
  const html = render([samples.highlight, samples.underline], { highlight: 'binary search' });
  assert.ok(html.includes('aria-label="Highlight: binary search"'));
  assert.ok(html.includes('aria-label="Actions for Highlight: binary search"'));
  assert.ok(html.includes('aria-label="Underline"'), 'words that could not be read are left out');
});

test('a PDF without annotations says so', () => assert.match(render([]), /No annotations yet/));
