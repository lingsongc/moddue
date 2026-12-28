import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { element, noteUpdate } from '../helpers/noteDocs';

const hook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('/noteStore.ts')) return { format: 'module', shortCircuit: true, source: 'export const noteTextStore = {}; export function onNoteTextChange() {}' };
  if (url.endsWith('/appDatabase.ts')) return { format: 'module', shortCircuit: true, source: 'export const appDatabaseName = "test";' };
  return nextLoad(url, context);
} });
const { watchNoteFiles } = await import('../../src/shared/features/notes/data-access/watchNoteFiles');
hook.deregister();

test('lists refresh when a file is added to or removed from a note’s text, and not while typing', async () => {
  const listeners = new Set<(noteId: string) => void>();
  let refreshes = 0;
  let fileIds: string[] = [];
  let typed = 'a';
  const stop = watchNoteFiles({ delay: 1, refresh: () => { refreshes++; },
    onTextChange: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    store: { load: async () => ({ update: noteUpdate(element('paragraph', [typed, ...fileIds.map(id => element('file', [], { id, name: id }))])), seq: 1, contentVersion: 2 }) } });
  const change = async (ids: string[]) => {
    fileIds = ids;
    typed += 'a';
    listeners.forEach(listener => listener('n'));
    await new Promise(resolve => setTimeout(resolve, 30));
    return refreshes;
  };
  const first = await change(['f']);
  assert.equal(await change(['f']), first);
  assert.equal(await change(['f', 'g']), first + 1);
  assert.equal(await change([]), first + 2);
  assert.equal(await change([]), first + 2);
  stop();
  assert.equal(await change(['f']), first + 2);
});
