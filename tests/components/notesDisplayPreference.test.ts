import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as preferences from '../../src/shared/shell/devicePreferences';

const saved = new Map<string, string>();
const storage = { getItem: (key: string) => saved.get(key) ?? null,
  setItem: (key: string, value: string) => { saved.set(key, value); }, removeItem: (key: string) => { saved.delete(key); } };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
const shown = () => renderToStaticMarkup(createElement(function DisplayChoices() {
  return `${preferences.useNotesFolderView()}/${preferences.useNotesFileView()}`;
}));
beforeEach(() => saved.clear());

test('Notes starts with folder Grid and file List, falling back from invalid saved choices', () => {
  assert.equal(shown(), 'grid/list');
  saved.set('moddue-notes-folder-view', 'unknown');
  saved.set('moddue-notes-file-view', 'unknown');
  assert.equal(shown(), 'grid/list');
});

test('folder and file choices are independent and survive remounting', () => {
  preferences.setNotesFolderView('list');
  assert.equal(shown(), 'list/list');
  preferences.setNotesFileView('grid');
  assert.equal(shown(), 'list/grid');
  assert.equal(saved.get('moddue-notes-folder-view'), 'list');
  assert.equal(saved.get('moddue-notes-file-view'), 'grid');
  preferences.setNotesFolderView('grid');
  assert.equal(shown(), 'grid/grid');
});

test('choices remain usable for the session when device storage is refused', () => {
  const refused = () => { throw new Error('refused'); };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: refused, setItem: refused, removeItem: refused } });
  try {
    preferences.setNotesFolderView('list');
    preferences.setNotesFileView('grid');
    assert.equal(shown(), 'list/grid');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
    preferences.setNotesFolderView('grid');
    preferences.setNotesFileView('list');
  }
});
