// A file placed in a note's text: its ID, and its name when it was added, which stands in for it in Markdown, copied text
// and wherever the file itself isn't available. Written in Markdown as a link to the file's attachment address.
import { mergeAttributes, Node } from '@tiptap/core';
import { attachmentScheme, fileNode } from '../../../sync/notes/noteText';
import { textDollar } from './noteMath';

const written = /^\[((?:\\[^\n]|[^\\[\]\n])*)\]\(attachment:([^\s()<>]+)\)/;
const heldId = 'data-note-file';

export const NoteFile = Node.create({
  name: fileNode,
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({
    id: { default: null, parseHTML: (element: HTMLElement) => element.getAttribute(heldId), renderHTML: ({ id }: Record<string, unknown>) => ({ [heldId]: id }) },
    name: { default: '', parseHTML: (element: HTMLElement) => element.getAttribute('data-name') ?? element.textContent ?? '',
      renderHTML: ({ name }: Record<string, unknown>) => ({ 'data-name': name }) },
  }),
  parseHTML: () => [{ tag: `span[${heldId}]` }],
  renderHTML: ({ node, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes), String(node.attrs.name)],
  renderText: ({ node }) => String(node.attrs.name),
  markdownTokenizer: {
    name: fileNode,
    level: 'inline',
    start: (source: string) => source.indexOf('['),
    tokenize: (source: string) => {
      const match = written.exec(source);
      const id = match && readId(match[2]);
      return id ? { type: fileNode, raw: match[0], id, text: match[1].replace(/\\(.)/g, '$1') } : undefined;
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode(fileNode, { id: token.id, name: token.text ?? '' }),
  renderMarkdown: node => {
    const name = String(node.attrs?.name ?? '').replace(/\s+/g, ' ').replace(/[\\[\]*_`~<>&|]/g, '\\$&').replaceAll('$', textDollar);
    return `[${name}](${attachmentScheme}${encodeURIComponent(String(node.attrs?.id ?? '')).replace(/[()]/g, escape)})`;
  },
});

function readId(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}
