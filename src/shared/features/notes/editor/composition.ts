// Keeps a word being composed on Android, such as one typed in Pinyin, open through a pause. ProseMirror ends any
// composition there after five seconds without a key, which leaves the letters typed so far in place of the word.
import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

export const OpenComposition = Extension.create({
  name: 'openComposition',
  addProseMirrorPlugins: () => [new Plugin({ view: keepCompositionOpen })],
});

/** Listens after ProseMirror, which starts its timer on the same events and has no setting for it. */
export function keepCompositionOpen(view: EditorView): { destroy(): void } {
  const { dom } = view;
  const stopTimer = () => clearTimeout((view as unknown as { input?: { composingTimeout?: number } }).input?.composingTimeout);
  for (const type of ['compositionstart', 'compositionupdate']) dom.addEventListener(type, stopTimer);
  return { destroy() { for (const type of ['compositionstart', 'compositionupdate']) dom.removeEventListener(type, stopTimer); } };
}
