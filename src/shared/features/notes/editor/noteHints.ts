// Hints drawn over a note's text and never saved in it: where to start in an empty note, and what a search found.
import { Extension, type Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { fileNode } from '../../../sync/notes/noteText';
import { foldText } from '../noteSearch';

export type FoundText = { from: number; to: number };
// The words rather than their place, as the text is drawn again when its saved copy is read.
type Words = readonly string[] | null;
const key = new PluginKey<Words>('noteHints');
const emptyHint = 'Start writing, or type @ to add a file';
const shownFor = 3_000;
// Splits text into letters with their accents, which may be stored as characters of their own.
const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export const NoteHints = Extension.create({
  name: 'noteHints',
  addProseMirrorPlugins() {
    const { editor } = this;
    return [new Plugin<Words>({
      key,
      state: {
        init: () => null,
        apply: (tr, words) => tr.getMeta(key) !== undefined ? tr.getMeta(key) as Words : words,
      },
      props: { decorations: state => {
        const { doc } = state;
        const words = key.getState(state);
        const found = words && findWords(doc, words);
        if (found) return DecorationSet.create(doc, [Decoration.inline(found.from, found.to, { 'data-found': '' })]);
        const first = doc.firstChild;
        if (!editor.isEditable || doc.childCount !== 1 || first?.type.name !== 'paragraph' || first.content.size > 0) return null;
        return DecorationSet.create(doc, [Decoration.node(0, first.nodeSize, { 'data-empty-hint': emptyHint })]);
      } },
    })];
  },
});

/** Scrolls to the first of the words in the text and marks it for a moment. */
export function showFound(editor: Editor, words: readonly string[]): void {
  const found = findWords(editor.state.doc, words);
  if (!found) return;
  const mark = (value: Words) => editor.view.dispatch(editor.state.tr.setMeta(key, value));
  mark(words);
  const { node } = editor.view.domAtPos(found.from);
  (node instanceof Element ? node : node.parentElement)?.scrollIntoView({ block: 'center', behavior: 'instant' });
  setTimeout(() => { if (!editor.isDestroyed) mark(null); }, shownFor);
}

/** The first of the words in the text, in an equation's LaTeX or in a file's name. */
export function findWords(doc: ProseMirrorNode, words: readonly string[]): FoundText | null {
  let found: FoundText | null = null;
  doc.descendants((block, position) => {
    if (found) return false;
    if (!block.isTextblock && !block.isAtom) return true;
    // The compared text with the place of each of its letters, as folding can turn one letter into two.
    let folded = '';
    const places: FoundText[] = [];
    const add = (text: string, from: number, to: number) => {
      const added = foldText(text);
      for (let count = added.length; count > 0; count--) places.push({ from, to });
      folded += added;
    };
    const read = (node: ProseMirrorNode, at: number) => {
      if (node.isText) {
        let from = at;
        for (const { segment } of letters.segment(node.text!)) { add(segment, from, from + segment.length); from += segment.length; }
      } else add(String((node.type.name === fileNode ? node.attrs.name : node.attrs.latex) ?? ' '), at, at + node.nodeSize);
    };
    if (block.isTextblock) block.forEach((node, offset) => read(node, position + 1 + offset));
    else read(block, position);
    const [first] = words.map(word => ({ at: folded.indexOf(word), length: word.length })).filter(({ at }) => at >= 0).sort((a, b) => a.at - b.at);
    if (first) found = { from: places[first.at].from, to: places[first.at + first.length - 1].to };
    return false;
  });
  return found;
}
