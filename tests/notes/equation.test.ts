import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fieldCanRead, renderEquation } from '../../src/shared/features/notes/editor/equation';
import { mathToolGroups } from '../../src/shared/features/notes/components/mathTools';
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

test('a source with links, classes, styles or definitions is never opened in the math field', () => {
  for (const latex of ['\\href{https://example.com}{y}', 'x+\\url{https://example.com}', '\\htmlData{x=1}{y}', '\\htmlStyle{color:red}{y}',
    '\\class{stolen}{y}', '\\cssId{a}{y}', '\\style{color:red}{y}', '\\def\\a{x}\\a', '\\frac{1}{<b>']) {
    assert.equal(fieldCanRead(latex, false), false, latex);
  }
  for (const latex of ['\\frac{1}{2}', '\\int_0^1 x\\,dx', '\\placeholder{}^{2}', '\\left(x\\right)', '']) assert.equal(fieldCanRead(latex, false), true, latex);
});

test('what the math field writes for typed shortcuts can be drawn', () => {
  for (const latex of ['^{\\doubleprime}', '\\slash', '\\Colon', '\\twoheadrightarrowtail', '\\questeq']) assert.ok(renderEquation(latex, false), latex);
});

test('every math tool inserts something a note can draw, with its empty slots', () => {
  for (const { sets } of mathToolGroups) {
    const tools = sets.flat();
    for (const { label, face, template } of tools) {
      assert.ok(renderEquation(face, false), label);
      assert.ok(renderEquation(template.replace(/#[0@?]/g, '\\placeholder{}'), false), label);
    }
  }
});
