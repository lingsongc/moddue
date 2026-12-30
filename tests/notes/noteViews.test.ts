import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSchema } from '@tiptap/core';
import { noteExtensions } from '../../src/shared/features/notes/editor/noteExtensions';
import { noteViewExtensions } from '../../src/shared/features/notes/editor/noteViews';

test('an image’s web address is never written where the browser would load it', () => {
  const { nodes } = getSchema(noteViewExtensions());
  const image = nodes.image.create({ src: 'https://example.com/pixel.png', alt: 'A chart' });
  const [tag, attributes] = nodes.image.spec.toDOM!(image) as unknown as [string, Record<string, string>];
  assert.equal(tag, 'img');
  assert.equal(attributes.src, undefined);
  assert.ok(Object.values(attributes).includes('https://example.com/pixel.png'));
});

test('the views show the same nodes, marks and attributes a note can hold', () => {
  const describe = (extensions: ReturnType<typeof noteExtensions>) => {
    const { nodes, marks } = getSchema(extensions);
    return [nodes, marks].map(types => Object.entries(types).map(([name, type]) => [name, Object.keys(type.spec.attrs ?? {}).sort()]).sort());
  };
  assert.deepEqual(describe(noteViewExtensions()), describe(noteExtensions()));
});
