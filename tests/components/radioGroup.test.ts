import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  return url.endsWith('.css') ? { format: 'module', source: 'export default {}', shortCircuit: true } : nextLoad(url, context);
} });
const { RadioGroup } = await import('../../src/shared/components/RadioGroup/RadioGroup');
cssHook.deregister();

test('a hidden label still names the group without showing any text above the choices', () => {
  const html = renderToStaticMarkup(createElement(RadioGroup, { label: 'Theme', isLabelHidden: true, isRequired: false,
    options: [{ value: 'light', label: 'Light' }] }));
  assert.match(html, /role="radiogroup"[^>]*aria-label="Theme"|aria-label="Theme"[^>]*role="radiogroup"/);
  assert.equal(html.replace(/<[^>]*>/g, ''), 'Light');
});
