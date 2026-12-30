import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const hook = registerHooks({ load: (url, context, nextLoad) => url.endsWith('.css')
  ? { format: 'module', shortCircuit: true, source: 'export default {}' } : nextLoad(url, context) });
const { PdfToolbar } = await import('../../src/shared/features/pdf/components/PdfToolbar');
hook.deregister();
const { sharedStyle } = await import('../../src/shared/features/pdf/annotationStyles');
const { stepPastBlanks } = await import('../../src/shared/features/pdf/historySteps');
const { nextToClose } = await import('../../src/shared/features/pdf/viewerBack');

const nothing = () => {};
const render = (props: Partial<ComponentProps<typeof PdfToolbar>>) => renderToStaticMarkup(createElement(PdfToolbar, { tool: null, onTool: nothing,
  canUndo: false, canRedo: false, onUndo: nothing, onRedo: nothing, style: null, fingers: null, selection: null, pictures: { onChoose: nothing, onPaste: null }, isCompact: false, ...props }));
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>/g)].map(([tag]) => tag);
const names = (html: string) => buttons(html).map(tag => /aria-label="([^"]+)"/.exec(tag)?.[1]);
const style = { kind: 'textBox' as const, colour: '#1d4ed8', textSize: 18, width: null, setColour: nothing, setTextSize: nothing, setWidth: nothing };

test('the toolbar offers every tool by name and says which one is chosen', () => {
  const html = render({ tool: 'underline' });
  assert.match(html, /role="toolbar"[^>]*aria-label="Annotate"|aria-label="Annotate"[^>]*role="toolbar"/);
  assert.deepEqual(names(html), ['Undo', 'Redo', 'Text highlight', 'Underline', 'Strikethrough', 'Pen', 'Freehand highlighter', 'Eraser', 'Comment', 'Text box', 'Shapes', 'Picture']);
  assert.deepEqual(buttons(html).filter(tag => tag.includes('aria-pressed="true"')).map(tag => /aria-label="([^"]+)"/.exec(tag)?.[1]), ['Underline']);
});

test('where space is short, the main tools and the chosen one stay in view and the rest are behind a More button', () => {
  assert.deepEqual(names(render({ isCompact: true })), ['Text highlight', 'Pen', 'Eraser', 'Comment', 'Colour', 'Undo', 'More tools']);
  const html = render({ isCompact: true, tool: 'underline', style: { ...style, kind: 'underline', textSize: null } });
  assert.deepEqual(names(html), ['Underline', 'Pen', 'Eraser', 'Comment', 'Colour, Blue', 'Undo', 'More tools']);
  assert.deepEqual(names(render({ isCompact: true, style, selection: { onEdit: nothing, note: null, onDelete: nothing } })),
    ['Undo', 'Redo', 'Edit text', 'Colour, Blue', 'Text size, 18', 'Delete']);
});

test('a chosen shape is named, in the main row where space is short', () => {
  assert.equal(names(render({ tool: 'arrow' })).at(-2), 'Shapes, arrow');
  assert.ok(names(render({ isCompact: true, tool: 'arrow' })).includes('Arrow'));
});

test('Undo and Redo are available only when there is something to undo or redo', () => {
  const disabled = (html: string) => buttons(html).filter(tag => / disabled=/.test(tag)).map(tag => /aria-label="([^"]+)"/.exec(tag)?.[1]);
  assert.deepEqual(disabled(render({})), ['Undo', 'Redo']);
  assert.deepEqual(disabled(render({ canUndo: true })), ['Redo']);
});

test('a chosen tool says its colour and text size', () => {
  assert.deepEqual(names(render({ tool: 'textBox', style })).slice(-2), ['Colour, Blue', 'Text size, 18']);
  assert.deepEqual(names(render({ tool: 'highlight', style: { ...style, kind: 'highlight', colour: '#ffd54a', textSize: null } })).slice(-1), ['Colour, Yellow']);
});

test('the pen offers its colour and line width, and on a touch screen whether fingers draw', () => {
  const pen = { ...style, kind: 'pen' as const, colour: '#c62828', textSize: null, width: 2 };
  assert.deepEqual(names(render({ tool: 'pen', style: pen })).slice(-2), ['Colour, Red', 'Line width, medium']);
  const html = render({ tool: 'pen', style: pen, fingers: { draw: true, setDraw: nothing } });
  assert.equal(names(html).at(-1), 'Draw with finger');
  assert.match(buttons(html).at(-1)!, /aria-pressed="true"/);
  assert.deepEqual(names(render({ tool: 'eraser', fingers: { draw: false, setDraw: nothing } })).slice(-2), ['Picture', 'Draw with finger']);
});

test('a selected annotation offers its own changes and Delete instead of the tools', () => {
  assert.deepEqual(names(render({ style, selection: { onEdit: nothing, note: null, onDelete: nothing } })), ['Undo', 'Redo', 'Edit text', 'Colour, Blue', 'Text size, 18', 'Delete']);
  assert.deepEqual(names(render({ selection: { onEdit: null, note: null, onDelete: nothing } })), ['Undo', 'Redo', 'Delete']);
  for (const [exists, name] of [[true, 'Open note'], [false, 'Add note']] as const) {
    assert.deepEqual(names(render({ selection: { onEdit: null, note: { exists, onOpen: nothing }, onDelete: nothing } })), ['Undo', 'Redo', name, 'Delete']);
  }
});

test('several selected annotations offer only what all of them can be given, and say where they differ', () => {
  const pen = { kind: 'pen' as const, colour: '#c62828', textSize: null, width: 2 }, highlighter = { ...pen, kind: 'highlighter' as const, colour: '#ffd54a', width: 14 };
  const offered = (...marks: Parameters<typeof sharedStyle>[0]) => {
    const shared = sharedStyle(marks);
    return names(render({ style: shared && { ...style, ...shared }, selection: { onEdit: null, note: null, onDelete: nothing } })).slice(2, -1);
  };
  assert.deepEqual(offered(pen, pen), ['Colour, Red', 'Line width, medium']);
  assert.deepEqual(offered(pen, { ...pen, colour: '#1d4ed8', width: 4 }), ['Colour, mixed', 'Line width, mixed']);
  assert.deepEqual(offered(pen, { ...pen, kind: 'underline', width: null }), ['Colour, Red']);
  assert.deepEqual(offered({ ...pen, kind: 'textBox', textSize: 12, width: null }, { ...pen, kind: 'textBox', textSize: 14, width: null }), ['Colour, Red', 'Text size, mixed']);
  assert.deepEqual(offered(pen, highlighter), []);
  assert.deepEqual(offered({ ...pen, kind: 'rectangle' }, { ...pen, kind: 'arrow' }), ['Colour, Red', 'Line width, medium']);
});

test('Escape and Back put down what is in use before closing the viewer', () => {
  const open = { typing: true, tool: true, selection: true, find: true };
  const closed: string[] = [];
  for (let next = nextToClose(open); next !== 'viewer'; next = nextToClose(open)) { closed.push(next); open[next] = false; }
  assert.deepEqual(closed, ['typing', 'tool', 'selection', 'find']);
});

test('undoing and redoing never stops at a comment without text', async () => {
  // Placed empty, then written; and another placed empty, then removed.
  for (const states of [['', 'blank', 'text'], ['', 'blank', '']]) {
    let at = states.length - 1;
    const isBlank = () => states[at] === 'blank';
    await stepPastBlanks(() => { at -= 1; }, () => at > 0, isBlank);
    assert.equal(at, 0);
    await stepPastBlanks(() => { at += 1; }, () => at < states.length - 1, isBlank);
    assert.equal(at, states.length - 1);
  }
});
