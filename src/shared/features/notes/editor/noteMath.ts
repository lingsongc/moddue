// Equations in notes: inline and block, with the `$` rules that keep prices as text. An equation the plain `$…$` form can't
// carry is written as $`…`$, which GitHub also reads.
import { BlockMath, InlineMath } from '@tiptap/extension-mathematics';

const plain = /^\$(?![\s$`])((?:\\\$|[^$])*?[^\s\\])\$(?![\d$])/;
const quoted = /^\$`([^`]+)`\$/;

/** The equation the text starts with, or null. */
function readInlineMath(source: string): { raw: string; latex: string } | null {
  const match = quoted.exec(source) ?? plain.exec(source);
  return match && { raw: match[0], latex: match[1] };
}

export const NoteInlineMath = InlineMath.extend({
  markdownTokenizer: {
    name: 'inlineMath',
    level: 'inline',
    start: (source: string) => source.indexOf('$'),
    tokenize: (source: string) => {
      const found = readInlineMath(source);
      return found ? { type: 'inlineMath', ...found } : undefined;
    },
  },
  renderMarkdown: node => {
    const latex = String(node.attrs?.latex ?? '');
    // One still empty in the math field has nothing to write.
    if (!latex.trim()) return '';
    const simple = !node.attrs?.quoted && readInlineMath(`$${latex}$`);
    return simple && simple.latex === latex && !latex.includes('\n') ? `$${latex}$` : `$\`${latex}\`$`;
  },
  // Typing never makes an equation, so a typed $x$ stays as it was written.
  addInputRules: () => [],
});

export const NoteBlockMath = BlockMath.extend({
  // Only a line that starts with $$ can begin one, so $$ later in a line never splits its paragraph.
  markdownTokenizer: {
    ...BlockMath.config.markdownTokenizer!,
    start: (source: string) => {
      const line = source.indexOf('\n$$');
      return line < 0 ? -1 : line + 1;
    },
  },
  renderMarkdown(node, helpers, context) {
    return String(node.attrs?.latex ?? '').trim() ? this.parent?.(node, helpers, context) ?? '' : '';
  },
  addInputRules: () => [],
});

/** A private character standing for a `$` typed as text, so it can be told apart from an equation's while Markdown is written. */
export const textDollar = '\uE024';

/** Writes text dollars back, escaping only those that would start an equation. */
export function writeTextDollars(markdown: string): string {
  if (!markdown.includes(textDollar)) return markdown;
  return markdown.split(/(\n[ \t]*\n)/).map(block => {
    let written = '';
    // From the end, because whether a dollar starts an equation depends on what follows it.
    for (let index = block.length - 1; index >= 0; index--) {
      if (block[index] !== textDollar) { written = block[index] + written; continue; }
      const candidate = `$${written}`;
      written = readInlineMath(candidate) || startsBlockMath(block, index, candidate) ? `\\${candidate}` : candidate;
    }
    return written;
  }).join('');
}

// At the start of a line, which may be inside a list or quote.
function startsBlockMath(block: string, index: number, candidate: string): boolean {
  const line = block.slice(block.lastIndexOf('\n', index) + 1, index);
  return candidate.startsWith('$$') && /^[\s>]*(?:[-+*]|\d+[.)])?[\s>]*(?:\[[ xX]\] )?$/.test(line);
}
