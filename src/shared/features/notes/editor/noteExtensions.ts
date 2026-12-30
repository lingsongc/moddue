// The full set of nodes and marks a note can hold, with how each is written as Markdown. Rendering a note removes any node
// missing from here, so this set only grows, and noteContentVersion goes up whenever a node, mark or attribute is added.
import { Extension, type Extensions } from '@tiptap/core';
import { CodeBlock } from '@tiptap/extension-code-block';
import { Heading } from '@tiptap/extension-heading';
import { Image } from '@tiptap/extension-image';
import { Link } from '@tiptap/extension-link';
import { ListItem, TaskItem, TaskList } from '@tiptap/extension-list';
import { Paragraph } from '@tiptap/extension-paragraph';
import { TableCell, TableHeader, TableKit } from '@tiptap/extension-table';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { canJoin } from '@tiptap/pm/transform';
import { StarterKit } from '@tiptap/starter-kit';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { ImageGuard } from './imageGuard';
import { NoteFile } from './noteFile';
import { NoteBlockMath, NoteInlineMath } from './noteMath';

export const noteContentVersion = 2;

const allowedLink = /^(?:https?:\/\/|mailto:)/i;
export const isAllowedLink = (address: string) => allowedLink.test(address.trim());

const NoteParagraph = Paragraph.extend({
  renderMarkdown(node, helpers, context) {
    return escapeLineStarts(this.parent?.(node, helpers, context) ?? '');
  },
});

/** Stands for an empty list item in Markdown, where a bare marker can read as text. */
export const emptyItemText = '&nbsp;';

const NoteListItem = ListItem.extend({
  renderMarkdown(node, helpers, context) {
    const written = this.parent?.(node, helpers, context) ?? '';
    return node.content?.[0]?.content?.length ? written : written.replace(/^(\S+) (?!&nbsp;)/, `$1 ${emptyItemText}`);
  },
});

const NoteHeading = Heading.extend({
  // Deeper Markdown headings become the smallest one notes have.
  parseMarkdown: (token, helpers) => helpers.createNode('heading', { level: Math.min(token.depth ?? 1, 3) }, helpers.parseInline(token.tokens ?? [])),
});

const NoteCodeBlock = CodeBlock.extend({
  // The fence is longer than any run of backticks inside.
  renderMarkdown: node => {
    const code = (node.content ?? []).map(child => child.text ?? '').join('');
    const longest = Math.max(2, ...(code.match(/`+/g) ?? []).map(run => run.length));
    const fence = '`'.repeat(longest + 1);
    return `${fence}${node.attrs?.language ?? ''}\n${code}\n${fence}`;
  },
});

const NoteLink = Link.extend({
  parseMarkdown: (token, helpers) => {
    const content = helpers.parseInline(token.tokens ?? []);
    return isAllowedLink(token.href ?? '') ? helpers.applyMark('link', content, { href: token.href, title: token.title || null }) : content;
  },
});

const listTypes = new Set(['bulletList', 'orderedList', 'taskList']);

// Two lists of one kind in a row read as one list in Markdown, so an edit that leaves them so joins them. Another device's
// edits are left alone.
const JoinLists = Extension.create({
  name: 'joinLists',
  addProseMirrorPlugins: () => [new Plugin({
    key: new PluginKey('joinLists'),
    appendTransaction: (transactions, _, state) => {
      if (!transactions.some(transaction => transaction.docChanged && !transaction.getMeta(ySyncPluginKey))) return null;
      let joined: Transaction | null = null;
      for (let position = nextListJoin(state.tr); position !== null; position = nextListJoin(joined)) {
        joined = (joined ?? state.tr).join(position);
      }
      return joined;
    },
  })],
});

function nextListJoin({ doc }: Transaction): number | null {
  let found: number | null = null;
  doc.descendants((node, position, _, index) => {
    if (found !== null || node.isTextblock) return false;
    const before = index > 0 ? doc.resolve(position).nodeBefore : null;
    if (before && before.type === node.type && listTypes.has(node.type.name) && canJoin(doc, position)) found = position;
    return found === null;
  });
  return found;
}

/** The full node set. Views that need React are added by the editor component. */
export function noteExtensions(): Extensions {
  return [
    // Yjs undo replaces undoRedo. trailingNode would write a paragraph into a note just by opening it.
    StarterKit.configure({ underline: false, undoRedo: false, trailingNode: false, paragraph: false, heading: false, codeBlock: false, listItem: false, link: false }),
    NoteParagraph,
    NoteHeading.configure({ levels: [1, 2, 3] }),
    NoteCodeBlock,
    NoteLink.configure({ openOnClick: false, autolink: true, isAllowedUri: isAllowedLink, defaultProtocol: 'https' }),
    TableKit.configure({ table: { resizable: false }, tableCell: false, tableHeader: false }),
    // Markdown keeps one paragraph in a cell.
    TableCell.extend({ content: 'paragraph' }),
    TableHeader.extend({ content: 'paragraph' }),
    NoteListItem,
    TaskList,
    TaskItem.configure({ nested: true }),
    Image.configure({ allowBase64: false }),
    NoteInlineMath,
    NoteBlockMath,
    NoteFile,
    ImageGuard,
    JoinLists,
  ];
}

// Escapes what would make a line of a paragraph read as another kind of block.
function escapeLineStarts(markdown: string): string {
  return markdown.split('\n').map(line => line
    .replace(/^[ \t]+/, space => space.replaceAll(' ', '&#32;').replaceAll('\t', '&#9;'))
    .replace(/^(#{1,6})(?=\s|$)/, '\\$1')
    .replace(/^([-+])(?=\s|$|-)/, '\\$1')
    .replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2')
    .replace(/^=/, '\\=')
    .replace(/^\|/, '\\|')).join('\n');
}
