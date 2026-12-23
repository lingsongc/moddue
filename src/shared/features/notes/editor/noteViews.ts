// How notes behave on screen, on top of what they can hold: images are never loaded from the web, equations show their
// source when they can't be drawn, and a paragraph can always be added below a final table, code block or image.
import { Extension, type Editor, type Extensions } from '@tiptap/core';
import { Image } from '@tiptap/extension-image';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { attachmentScheme } from '../../../sync/notes/noteText';
import { isAllowedLink, noteExtensions } from './noteExtensions';

const heldSource = 'data-note-src';

// A note is drawn as plain HTML before its views take over, and copied as HTML, so there too the address is only held in a
// data attribute, which the browser doesn't load.
const NoteImageView = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), src: { default: null,
      parseHTML: (element: HTMLElement) => element.getAttribute(heldSource) ?? element.getAttribute('src'),
      renderHTML: ({ src }: Record<string, unknown>) => src ? { [heldSource]: src } : {} } };
  },
  parseHTML() {
    return [...this.parent?.() ?? [], { tag: `img[${heldSource}]` }];
  },
  addNodeView: () => ({ node }) => ({ dom: imageView(node) }),
}).configure({ allowBase64: false });

/** Every note node and mark, with its view. */
export function noteViewExtensions(): Extensions {
  return [...noteExtensions().map(extension => {
    if (extension.name === 'image') return NoteImageView;
    if (extension.name === 'inlineMath' || extension.name === 'blockMath') return extension.configure({ katexOptions: { throwOnError: false } });
    return extension;
  }), ParagraphBelow];
}

/** An image from a web address is a link, because loading it would tell the site the note was opened. */
export function imageView({ attrs }: Pick<ProseMirrorNode, 'attrs'>): HTMLElement {
  const source = String(attrs.src ?? '');
  const name = String(attrs.alt ?? '').trim();
  const box = document.createElement('div');
  box.dataset.noteImage = '';
  if (isAllowedLink(source)) {
    const link = document.createElement('a');
    link.href = source;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = name ? `${name} (${source})` : source;
    box.append(link);
  } else {
    box.textContent = source.startsWith(attachmentScheme) && name ? `Image: ${name}` : 'Image';
  }
  return box;
}

const closedBlocks = new Set(['table', 'codeBlock', 'image', 'blockMath']);

const ParagraphBelow = Extension.create({
  name: 'paragraphBelow',
  addKeyboardShortcuts() {
    return { ArrowDown: ({ editor }: { editor: Editor }) => isAtEnd(editor.view) && addParagraphBelow(editor.view) };
  },
  addProseMirrorPlugins: () => [new Plugin({
    key: new PluginKey('paragraphBelow'),
    props: { handleDOMEvents: { mousedown(view, event) {
      const last = view.dom.lastElementChild;
      if (event.button !== 0 || event.target !== view.dom || !last || event.clientY <= last.getBoundingClientRect().bottom || !addParagraphBelow(view)) return false;
      event.preventDefault();
      view.focus();
      return true;
    } } },
  })],
});

/** Whether Down has nowhere further to go: on the last block's last line, and in a table's last row. */
function isAtEnd(view: EditorView): boolean {
  const { doc, selection } = view.state;
  const { $to, empty } = selection;
  if (!(selection instanceof TextSelection)) return $to.pos === doc.content.size;
  if (!empty || $to.index(0) !== doc.childCount - 1 || !view.endOfTextblock('down')) return false;
  return doc.lastChild?.type.name !== 'table' || $to.index(1) === doc.lastChild.childCount - 1;
}

function addParagraphBelow(view: EditorView): boolean {
  const { doc, schema, tr } = view.state;
  if (!view.editable || !doc.lastChild || !closedBlocks.has(doc.lastChild.type.name)) return false;
  const end = doc.content.size;
  tr.insert(end, schema.nodes.paragraph.create());
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView());
  return true;
}
