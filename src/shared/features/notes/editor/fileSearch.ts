// Typing @ at the start of a word searches the files to place in the text. The search runs in the editor's own plugin; what
// it finds is shown by the FileSearch component, which also takes the arrow keys and Enter while it is open.
import { Extension, type Editor } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { Suggestion } from '@tiptap/suggestion';
import type { AttachmentRecord } from '../../files/domain/attachment';

export type FileSearchState = { query: string; /** Follows the text being typed. */ host: HTMLElement };
export interface FileSearch {
  extension: Extension;
  getState(): FileSearchState | null;
  subscribe(listener: () => void): () => void;
  /** The typed @ and search, to be replaced by what is chosen; null once the search is closed. */
  range(editor: Editor): { from: number; to: number } | null;
  /** Set by the open list; returns whether it used the key. */
  onKey: ((event: KeyboardEvent) => boolean) | null;
}

const key = new PluginKey<{ active: boolean; range: { from: number; to: number } }>('fileSearch');

const windowMargin = 16;
// Near the right edge the list moves left instead of widening the page.
const keepInWindow = { name: 'keepInWindow', fn: ({ x, rects }: { x: number; rects: { floating: { width: number } } }) =>
  ({ x: Math.max(windowMargin, Math.min(x, document.documentElement.clientWidth - rects.floating.width - windowMargin)) }) };

export function createFileSearch(): FileSearch {
  let state: FileSearchState | null = null;
  const listeners = new Set<() => void>();
  const show = (next: FileSearchState | null) => {
    state = next;
    listeners.forEach(listener => listener());
  };
  const search: FileSearch = {
    getState: () => state,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    range: editor => {
      const current = key.getState(editor.state);
      return current?.active ? current.range : null;
    },
    onKey: null,
    extension: Extension.create({
      name: 'fileSearch',
      // Before the editor's own Enter and arrow keys.
      priority: 1000,
      addProseMirrorPlugins() {
        const { editor } = this;
        let unmount: (() => void) | null = null;
        return [Suggestion({
          editor, pluginKey: key, char: '@', allowSpaces: true, allowedPrefixes: [' ', '\u00a0', '(', '[', '/'],
          allow: ({ state: current, range }) => {
            const { code } = current.schema.marks;
            return !current.doc.resolve(range.from).parent.type.spec.code && !current.doc.rangeHasMark(range.from, range.to, code);
          },
          // Opens only by typing here, not by moving the cursor to an @ or by another device's edits.
          shouldShow: ({ transaction }) => key.getState(editor.state)?.active === true
            || (transaction.docChanged && !transaction.getMeta(ySyncPluginKey)),
          floatingUi: { middleware: [keepInWindow] },
          render: () => ({
            onStart: ({ query, mount }) => {
              const host = document.createElement('div');
              host.style.zIndex = '10';
              unmount = mount(host);
              show({ query, host });
            },
            onUpdate: ({ query }) => { if (state && state.query !== query) show({ ...state, query }); },
            onExit: () => {
              unmount?.();
              unmount = null;
              show(null);
            },
            onKeyDown: ({ event }) => event.key !== 'Escape' && (search.onKey?.(event) ?? false),
          }),
        })];
      },
    }),
  };
  return search;
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const mostShown = 50;

/** The files whose name has every word searched for: those in the note's own module first, then by name. */
export function findFiles<T extends { attachment: Pick<AttachmentRecord, 'filename' | 'moduleId'> }>(files: readonly T[], moduleId: string | null, query: string, most = mostShown): T[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const own = (file: T) => Number(file.attachment.moduleId === moduleId);
  return files.filter(({ attachment }) => words.every(word => attachment.filename.toLocaleLowerCase().includes(word)))
    .sort((a, b) => own(b) - own(a) || collator.compare(a.attachment.filename, b.attachment.filename))
    .slice(0, most);
}

/** Whether what follows the @ still reads as a search: text such as "meet @ 5pm" is left alone. */
export const isSearching = (query: string, found: number) => !/^\s/.test(query) && (found > 0 || !/\s/.test(query));
