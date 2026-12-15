import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { filesIn } from '../helpers/sourceFiles';

const source = resolve(import.meta.dirname, '../../src');
const importPattern = /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g;

function crossings(from: string, forbidden: string[]): string[] {
  return filesIn(join(source, from), /\.(ts|tsx)$/).flatMap(file => [...readFileSync(file, 'utf8').matchAll(importPattern)]
    .map(match => relative(source, resolve(dirname(file), match[1])).split(sep)[0])
    .filter(area => forbidden.includes(area))
    .map(area => `${relative(source, file)} imports from ${area}`));
}

test('the web view never imports from the app view', () => {
  assert.deepEqual(crossings('web', ['app']), []);
});

test('the app view never imports from the web view', () => {
  assert.deepEqual(crossings('app', ['web']), []);
});

test('shared code never imports from either view', () => {
  assert.deepEqual(crossings('shared', ['web', 'app']), []);
});
