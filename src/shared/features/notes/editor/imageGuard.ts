// Keeps image bytes out of a note's text: images carrying a data: address are removed from pasted content and from every
// change. Pasted images are stored as files instead.
import { Extension } from '@tiptap/core';
import { Fragment, Slice, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';

export const isDataImage = (type: string | undefined, attrs: Record<string, unknown> | undefined) =>
  type === 'image' && /^\s*data:/i.test(String(attrs?.src ?? ''));

export const ImageGuard = Extension.create({
  name: 'imageGuard',
  addProseMirrorPlugins: () => [new Plugin({
    key: new PluginKey('imageGuard'),
    props: { transformPasted: slice => new Slice(withoutDataImages(slice.content), slice.openStart, slice.openEnd) },
    appendTransaction: (transactions, _, state) => {
      if (!transactions.some(transaction => transaction.docChanged)) return null;
      const found: { from: number; to: number }[] = [];
      state.doc.descendants((node, position) => {
        if (isDataImage(node.type.name, node.attrs)) found.push({ from: position, to: position + node.nodeSize });
      });
      if (!found.length) return null;
      return found.reverse().reduce((transaction, { from, to }) => transaction.delete(from, to), state.tr);
    },
  })],
});

function withoutDataImages(content: Fragment): Fragment {
  const kept: ProseMirrorNode[] = [];
  content.forEach(node => {
    if (!isDataImage(node.type.name, node.attrs)) kept.push(node.isLeaf ? node : node.copy(withoutDataImages(node.content)));
  });
  return Fragment.from(kept);
}
