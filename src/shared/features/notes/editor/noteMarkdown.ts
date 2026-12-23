// Notes as Markdown and back. Works without a DOM. HTML in Markdown stays visible text, unsafe links lose their address and
// data: images are dropped.
import { getSchema, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import type { Schema } from '@tiptap/pm/model';
import { isDataImage } from './imageGuard';
import { emptyItemText, noteExtensions } from './noteExtensions';
import { textDollar, writeTextDollars } from './noteMath';

export interface NoteMarkdown { schema: Schema; parse(markdown: string): JSONContent; serialize(content: JSONContent): string }

const textBlocks = new Set(['paragraph', 'heading']);

export function createNoteMarkdown(): NoteMarkdown {
  const extensions = noteExtensions();
  const schema = getSchema(extensions);
  const manager = new MarkdownManager({ extensions });
  // Returning undefined leaves the characters to be read as text. A table cell writes its line breaks as <br>.
  manager.instance.use({ tokenizer: {
    html: () => undefined,
    tag: (source: string) => {
      const raw = /^<br\s*\/?>/i.exec(source)?.[0];
      return raw ? { type: 'br', raw } as never : undefined;
    },
  } });

  const checked = (node: JSONContent): JSONContent => {
    try {
      schema.nodeFromJSON(node).check();
      return node;
    } catch {
      return paragraph(plainText(node));
    }
  };

  return {
    schema,
    parse(markdown) {
      const content = blocksOf(manager.parse(markdown.replaceAll(textDollar, '$')).content ?? []).map(checked);
      return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
    },
    serialize(content) {
      return writeTextDollars(manager.serialize(markDollars(content)));
    },
  };
}

/** The content as Markdown gives it back, if each top-level block still matches one of the same type; otherwise null. */
export function throughMarkdown(markdown: NoteMarkdown, content: JSONContent): JSONContent | null {
  const result = markdown.parse(markdown.serialize(content));
  const before = content.content?.length ? content.content : [{ type: 'paragraph' }];
  return result.content?.length === before.length && before.every((block, index) => block.type === result.content![index].type) ? result : null;
}

const paragraph = (text: string): JSONContent => text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' };
const plainText = (node: JSONContent): string => node.text ?? (node.content ?? []).map(plainText).join(' ');

// Dollars typed as text are marked before writing, since only an equation's own may stay bare. Code keeps its characters.
function markDollars(node: JSONContent): JSONContent {
  if (node.type === 'codeBlock') return node;
  if (node.text !== undefined) {
    const isCode = node.marks?.some(mark => mark.type === 'code');
    const text = node.text.replaceAll(textDollar, '');
    return { ...node, text: isCode ? text : text.replaceAll('$', textDollar) };
  }
  return node.content ? { ...node, content: node.content.map((child, index, all) => quoteMath(markDollars(child), all[index + 1])) } : node;
}

// An equation directly followed by a digit, a dollar or another equation needs its longer form.
function quoteMath(node: JSONContent, next: JSONContent | undefined): JSONContent {
  return node.type === 'inlineMath' && next && (next.type === 'inlineMath' || /^[\d$]/.test(next.text ?? ''))
    ? { ...node, attrs: { ...node.attrs, quoted: true } } : node;
}

// Drops data: images, and lifts an image out of a line of text into its own block, where notes keep images.
function blocksOf(nodes: JSONContent[]): JSONContent[] {
  return nodes.filter(node => !isDataImage(node.type, node.attrs)).flatMap(node => {
    if (!node.content) return [node];
    if (!textBlocks.has(node.type ?? '')) {
      const content = blocksOf(node.content);
      if (node.type === 'listItem' && content[0]?.content?.length === 1 && content[0].content[0].text === emptyItemText) content[0] = { type: 'paragraph' };
      if (node.type === 'tableCell' || node.type === 'tableHeader') return [{ ...node, content: [content[0]?.type === 'paragraph' ? content[0] : { type: 'paragraph' }] }];
      const needsText = (node.type === 'listItem' || node.type === 'taskItem') && content[0]?.type !== 'paragraph';
      return content.length || needsText || !node.content.length ? [{ ...node, content: needsText ? [{ type: 'paragraph' }, ...content] : content }] : [];
    }
    const children = node.content.filter(child => !isDataImage(child.type, child.attrs));
    if (!children.some(child => child.type === 'image')) return [{ ...node, content: children }];
    const parts: JSONContent[] = [];
    let line: JSONContent[] = [];
    const endLine = () => { if (line.some(child => child.type !== 'text' || child.text?.trim())) parts.push({ ...node, content: line }); line = []; };
    for (const child of children) {
      if (child.type === 'image') { endLine(); parts.push(child); }
      else line.push(child);
    }
    endLine();
    return parts;
  });
}
