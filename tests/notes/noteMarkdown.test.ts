import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JSONContent } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { ImageGuard, isDataImage } from '../../src/shared/features/notes/editor/imageGuard';
import { createNoteMarkdown, throughMarkdown } from '../../src/shared/features/notes/editor/noteMarkdown';

const markdown = createNoteMarkdown();
const p = (...content: (string | JSONContent)[]): JSONContent => ({ type: 'paragraph',
  ...content.length && { content: content.map(part => typeof part === 'string' ? { type: 'text', text: part } : part) } });
const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content });
const item = (...content: JSONContent[]): JSONContent => ({ type: 'listItem', content });
const list = (type: string, ...items: JSONContent[]): JSONContent => ({ type, content: items });
const task = (checked: boolean, ...content: JSONContent[]): JSONContent => ({ type: 'taskItem', attrs: { checked }, content });
const marked = (text: string, ...marks: string[]): JSONContent => ({ type: 'text', text, marks: marks.map(type => ({ type })) });
const code = (text: string, language: string | null = null): JSONContent => ({ type: 'codeBlock', attrs: { language }, content: [{ type: 'text', text }] });
const cell = (type: string, ...content: (string | JSONContent)[]): JSONContent => ({ type, content: [p(...content)] });
const table = (...rows: JSONContent[][]): JSONContent => ({ type: 'table', content: rows.map(content => ({ type: 'tableRow', content })) });
const math = (latex: string): JSONContent => ({ type: 'inlineMath', attrs: { latex } });
const file = (name: string, id = 'a1-b2'): JSONContent => ({ type: 'file', attrs: { id, name } });
const plain = (content: JSONContent) => markdown.schema.nodeFromJSON(content).toJSON();

function unchanged(content: JSONContent, label: string) {
  const result = throughMarkdown(markdown, content);
  assert.ok(result, `${label}: ${markdown.serialize(content)}`);
  assert.deepEqual(plain(result), plain(content), `${label}: ${JSON.stringify(markdown.serialize(content))}`);
}

const cases: Record<string, JSONContent> = {
  'headings': doc({ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'One' }] }, { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Two' }] },
    { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Three' }] }),
  'bold, italic, strike and code': doc(p('a ', marked('bold', 'bold'), ' ', marked('italic', 'italic'), ' ', marked('strike', 'strike'), ' ', marked('code', 'code'))),
  'a nested bullet list': doc(list('bulletList', item(p('a'), list('bulletList', item(p('b')), item(p('c')))), item(p('d')))),
  'a nested numbered list': doc({ ...list('orderedList', item(p('a'), { ...list('orderedList', item(p('b'))), attrs: { start: 1, type: null } }), item(p('c'))), attrs: { start: 1, type: null } }),
  'a nested checklist': doc(list('taskList', task(true, p('a'), list('taskList', task(false, p('b')))), task(false, p('c')))),
  'a quote': doc({ type: 'blockquote', content: [p('a'), p('b')] }),
  'a code block with its language': doc(code('const a = 1;\n\nreturn `a`;', 'ts')),
  'an empty code block': doc({ type: 'codeBlock', attrs: { language: null } }),
  'a table': doc(table([cell('tableHeader', 'A'), cell('tableHeader', 'B')], [cell('tableCell', '1'), cell('tableCell')])),
  'a pipe in a cell': doc(table([cell('tableHeader', 'a|b')], [cell('tableCell', marked('c|d', 'code'))])),
  'a line break in a cell': doc(table([cell('tableHeader', 'a')], [cell('tableCell', 'b', { type: 'hardBreak' }, 'c')])),
  'a divider': doc(p('a'), { type: 'horizontalRule' }, p('b')),
  'a link': doc(p({ type: 'text', text: 'site', marks: [{ type: 'link', attrs: { href: 'https://example.com/a?b=c' } }] })),
  'a stored image': doc(p('a'), { type: 'image', attrs: { src: 'attachment:1', alt: 'a' } }, p('b')),
  'an equation in text': doc(p('so ', math('x^2'), ' holds')),
  'an equation beside digits': doc(p('a', math('x'), '5')),
  'an equation the short form can’t carry': doc(p(math(' x '))),
  'a block equation': doc(p('a'), { type: 'blockMath', attrs: { latex: '\\frac{a}{b}' } }),
  'a file': doc(p('see ', file('Slides.pdf'), ' and ', file('b.png', 'b'))),
  'a file whose name holds Markdown': doc(p('a $', file('[x] a_b *c* `d` $e$ ~~f~~ <g> &amp; h|i \\.pdf'), ' $5')),
  'a file in a table and a heading': doc({ type: 'heading', attrs: { level: 2 }, content: [file('a|b.pdf')] }, table([cell('tableHeader', file('a|b.pdf'), ' x')], [cell('tableCell', 'c')])),
  'blank paragraphs in the middle': doc(p('a'), p(), p(), p('b')),
  'blank paragraphs at the end': doc(p('a'), p(), p()),
  'a hard break': doc(p('a', { type: 'hardBreak' }, 'b')),
  'literal Markdown characters': doc(p('*a* a_b_c [a](b) `c` ~~d~~ \\ <b> &amp;')),
  'a paragraph that looks like a heading': doc(p('# not a heading')),
  'paragraphs that look like list items': doc(p('- a'), p('+ b'), p('1. c'), p('2) d')),
  'a line that looks like a list item after a break': doc(p('a', { type: 'hardBreak' }, '- b')),
  'text that looks like a quote or divider': doc(p('> a'), p('---'), p('***')),
  'text that looks like a table': doc(p('| a | b |', { type: 'hardBreak' }, '| --- | --- |')),
  'an empty note': doc(p()),
  'empty list items': doc(list('bulletList', item(p()), item(p('b')), item(p()))),
  'an empty checklist item': doc(list('taskList', task(false, p()), task(true, p()))),
  'code containing a fence': doc(code('```js\na\n```')),
  'code inside a list': doc(list('bulletList', item(p('a'), code('one\n\ntwo')))),
  'dollars in code': doc(p(marked('$a$', 'code')), code('echo $HOME and $PATH')),
};
for (const [label, content] of Object.entries(cases)) {
  test(`${label} is unchanged through Markdown`, () => unchanged(content, label));
}

test('prices stay text', () => {
  for (const text of ['Costs $5 and $10', '$10', '$5,$10', 'US$ and $', '$$', '$$x$$', '$a b$c', 'a $b $c$ d']) unchanged(doc(p(text)), text);
  assert.equal(markdown.serialize(doc(p('Costs $5 and $10'))).trim(), 'Costs $5 and $10');
});

test('a typed $x$ comes back as text, not an equation', () => {
  unchanged(doc(p('$x$')), 'alone');
  unchanged(doc(p('$x$ beside ', math('x'))), 'beside an equation');
  unchanged(doc(list('bulletList', item(p('$x$')), item(p('$$y$$')))), 'in a list');
});

test('$x$ in Markdown is an equation and \\$x\\$ is text', () => {
  assert.deepEqual(plain(markdown.parse('$E = mc^2$')), plain(doc(p(math('E = mc^2')))));
  assert.deepEqual(plain(markdown.parse('\\$x\\$')), plain(doc(p('$x$'))));
});

test('raw HTML stays visible text and never becomes markup', () => {
  for (const html of ['<script>x</script>', '<img src=x onerror=y>', 'a <b>bold</b> word', '<div>\n\nx\n\n</div>', '<!-- hidden -->']) {
    const node = markdown.schema.nodeFromJSON(markdown.parse(html));
    assert.equal(node.textBetween(0, node.content.size, '\n\n'), html);
    node.descendants(child => { assert.ok(['paragraph', 'text'].includes(child.type.name)); assert.equal(child.marks.length, 0); });
  }
});

test('a javascript: link loses its address', () => {
  assert.deepEqual(plain(markdown.parse('[a](javascript:alert(1))')), plain(doc(p('a'))));
  assert.deepEqual(plain(markdown.parse('[a](/handbooks)')), plain(doc(p('a'))));
});

test('data images are removed', () => {
  const data = 'data:image/png;base64,AAAA';
  assert.deepEqual(plain(markdown.parse(`a\n\n![x](${data})\n\nb ![x](${data}) c`)).content.map((block: JSONContent) => block.type), ['paragraph', 'paragraph']);
  const [plugin] = ImageGuard.config.addProseMirrorPlugins!.call({} as never);
  const image = (src: string) => markdown.schema.nodes.image.create({ src });
  const state = EditorState.create({ doc: markdown.schema.nodeFromJSON(doc(p('a'))), plugins: [plugin] });
  const next = state.apply(state.tr.insert(0, [image(data), image('attachment:1')]));
  const left: string[] = [];
  next.doc.descendants(node => { if (node.type.name === 'image') left.push(String(node.attrs.src)); assert.ok(!isDataImage(node.type.name, node.attrs)); });
  assert.deepEqual(left, ['attachment:1']);
});

test('an image inside a line of Markdown becomes its own block', () => {
  assert.deepEqual(plain(markdown.parse('a ![x](attachment:1) b')).content.map((block: JSONContent) => block.type), ['paragraph', 'image', 'paragraph']);
  assert.deepEqual(plain(markdown.parse('- ![x](attachment:1)')).content[0].content[0].content.map((block: JSONContent) => block.type), ['paragraph', 'image']);
});

test('Markdown a note can’t hold still parses to a valid note', () => {
  for (const source of ['##### Deep', '| a |\n| --- |\n| ![x](attachment:1) |', '[ref]: https://a.example\n\n[ref]', '> - a\n>   > b', '- [ ]', '1.', '\t']) {
    markdown.schema.nodeFromJSON(markdown.parse(source)).check();
  }
});

test('blocks that Markdown can’t hold one for one give no result', () => {
  const twoLists = doc(list('bulletList', item(p('a'))), list('bulletList', item(p('b'))));
  assert.equal(throughMarkdown(markdown, twoLists), null);
});

test('an equation left empty in the math field writes nothing', () => {
  assert.equal(markdown.serialize(doc(p('a', math(''), 'b'))), 'ab');
  assert.equal(markdown.serialize(doc(p('a'), { type: 'blockMath', attrs: { latex: '' } })).trim(), 'a');
});
