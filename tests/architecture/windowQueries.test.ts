import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { filesIn } from '../helpers/sourceFiles';

const root = resolve(import.meta.dirname, '../..');
const stylesQuery = /@media[^{]*\b(?:width|inline-size)\b/;
const codeQuery = /\b(?:min|max)-(?:width|inline-size)\s*:|\(\s*(?:width|inline-size)\s*[<>=]|\binnerWidth\b|visualViewport\??\.width|\bscreen\.width\b/;

function queriesWindowWidth(path: string, text: string): boolean {
  return (/\.(css|html)$/.test(path) ? stylesQuery : codeQuery).test(text);
}

function windowWidthQueries(): string[] {
  const files = [...filesIn(join(root, 'src'), /\.(css|html|ts|tsx)$/), ...filesIn(root, /\.html$/, false)];
  return files
    .filter(file => queriesWindowWidth(file, readFileSync(file, 'utf8')))
    .map(file => relative(root, file).split(sep).join('/'))
    .sort();
}

test('only the shared wide-window hook queries the window width', () => {
  assert.deepEqual(windowWidthQueries(), ['src/shared/shell/useWideWindow.ts']);
});

test('the window-width check catches every way of querying the window width', () => {
  assert.equal(queriesWindowWidth('a.css', '@media (min-width: 840px) { a { color: red } }'), true);
  assert.equal(queriesWindowWidth('a.css', '@media (max-inline-size: 600px) { a { color: red } }'), true);
  assert.equal(queriesWindowWidth('a.css', '@media (width >= 840px) { a { color: red } }'), true);
  assert.equal(queriesWindowWidth('a.html', '<style>@media (max-width: 600px) { a { color: red } }</style>'), true);
  assert.equal(queriesWindowWidth('a.ts', "matchMedia('(min-width: 840px)')"), true);
  assert.equal(queriesWindowWidth('a.ts', "matchMedia('(width >= 840px)')"), true);
  assert.equal(queriesWindowWidth('a.tsx', 'const wide = window.innerWidth > 840;'), true);
  assert.equal(queriesWindowWidth('a.ts', 'visualViewport?.width'), true);
  assert.equal(queriesWindowWidth('a.ts', 'screen.width'), true);
});

test('the window-width check ignores container, motion and pointer queries', () => {
  assert.equal(queriesWindowWidth('a.css', '@container form (max-width: 420px) { a { color: red } }'), false);
  assert.equal(queriesWindowWidth('a.css', '@media (prefers-reduced-motion: reduce) { a { max-inline-size: 100%; width: 10px } }'), false);
  assert.equal(queriesWindowWidth('a.css', '@media (pointer: coarse) { a { min-width: 48px } }'), false);
  assert.equal(queriesWindowWidth('a.ts', "matchMedia('(prefers-reduced-motion: reduce)')"), false);
  assert.equal(queriesWindowWidth('a.ts', 'function surfacePath(width: number) {}'), false);
});
