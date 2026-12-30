import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const hook = registerHooks({ load: (url, context, nextLoad) => url.endsWith('.css')
  ? { format: 'module', shortCircuit: true, source: 'export default {}' } : nextLoad(url, context) });
const { Button } = await import('../../src/shared/components/Button/Button');
hook.deregister();

const render = (isSelected?: boolean) => renderToStaticMarkup(createElement(Button, { isSelected, children: 'Bold' }));

test('a button says whether it is on only when it is a toggle', () => {
  assert.match(render(true), /aria-pressed="true"/);
  assert.match(render(false), /aria-pressed="false"/);
  assert.doesNotMatch(render(), /aria-pressed/);
});
