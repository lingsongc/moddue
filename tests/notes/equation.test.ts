import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderEquation } from '../../src/shared/features/notes/editor/equation';
import { Equation } from '../../src/shared/features/notes/editor/EquationView';

test('an equation is drawn with its meaning for assistive technology', () => {
  assert.match(renderEquation('\\frac{1}{2}', false)!, /<mfrac>/);
});

test('an equation can’t add links or HTML', () => {
  for (const latex of ['\\href{javascript:x}{y}', '\\href{https://example.com}{y}', '\\url{https://example.com}', '\\htmlClass{stolen}{y}',
    '\\htmlStyle{position:fixed}{y}', '\\includegraphics{https://example.com/pixel.png}']) {
    const html = renderEquation(latex, false) ?? '';
    assert.doesNotMatch(html, /<a\b|href=|<img|src=|class="[^"]*stolen|style="[^"]*position:fixed/, latex);
  }
  assert.doesNotMatch(renderEquation('\\text{<img src=x>}', false)!, /<img/);
});

test('an equation that can’t be drawn shows its source and says so', () => {
  const html = renderToStaticMarkup(createElement(Equation, { latex: '\\frac{1}{<b>', block: false }));
  assert.match(html, /\\frac\{1\}\{&lt;b&gt;/);
  assert.match(html, /Can’t show this equation\./);
});
