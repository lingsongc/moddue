import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { registerHooks } from 'node:module';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  return url.endsWith('.css') ? { format: 'module', source: 'export default {}', shortCircuit: true } : nextLoad(url, context);
} });
const { showToast, setDefaultToastPosition, toastQueues } = await import('../../src/shared/components/Toast/toastQueue');
const { ToastMessage } = await import('../../src/shared/components/Toast/Toast');
cssHook.deregister();

const messages = (position: keyof typeof toastQueues) => toastQueues[position].visibleToasts.map(toast => toast.content.message);
afterEach(() => {
  Object.values(toastQueues).forEach(queue => queue.clear());
  setDefaultToastPosition('bottom-right');
});

test('a toast closes by itself, later when it offers an action, and never when asked to stay', () => {
  showToast({ message: 'Plain' });
  showToast({ message: 'With action', action: { label: 'Restore', onPress() {} } });
  showToast({ message: 'Stays' }, { duration: null });
  const timeouts = toastQueues['bottom-right'].visibleToasts.map(toast => [toast.content.message, toast.timeout]);
  assert.deepEqual(timeouts, [['Stays', undefined], ['With action', 10_000], ['Plain', 6_000]]);
});

test('the returned function closes only its own toast', () => {
  const closeFirst = showToast({ message: 'First' });
  showToast({ message: 'Second' });
  closeFirst();
  assert.deepEqual(messages('bottom-right'), ['Second']);
});

test('a toast goes to the position asked for, otherwise to the default one', () => {
  setDefaultToastPosition('bottom-center');
  showToast({ message: 'Default' });
  showToast({ message: 'Top' }, { position: 'top-left' });
  assert.deepEqual(messages('bottom-center'), ['Default']);
  assert.deepEqual(messages('top-left'), ['Top']);
  assert.deepEqual(messages('bottom-right'), []);
});

test('older toasts wait behind the newest three and return as those close', () => {
  const close = ['One', 'Two', 'Three', 'Four'].map(message => showToast({ message }));
  assert.deepEqual(messages('bottom-right'), ['Four', 'Three', 'Two']);
  close[3]();
  assert.deepEqual(messages('bottom-right'), ['Three', 'Two', 'One']);
});

test('a toast shows its message and action with a Close button', () => {
  const html = renderToStaticMarkup(createElement(ToastMessage, { content: { title: 'Bin', message: 'Task moved to bin.',
    action: { label: 'Restore', onPress() {} } }, onClose() {} }));
  assert.match(html, /Bin/);
  assert.match(html, /Task moved to bin\./);
  assert.match(html, /Restore/);
  assert.match(html, /<button[^>]*aria-label="Close"/);
});
