import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepNotePlace, notePlace, notesDestination, rememberNotesPath } from '../../src/shared/shell/notesReturn';

test('Notes leads to its overview first, then back to where the user was, and to the overview from inside Notes', () => {
  assert.equal(notesDestination('/calendar'), '/notes');
  rememberNotesPath('/notes/note/a');
  rememberNotesPath('/calendar');
  assert.equal(notesDestination('/calendar'), '/notes/note/a');
  assert.equal(notesDestination('/notes/note/a'), '/notes');
  rememberNotesPath('/notes/week-3');
  assert.equal(notesDestination('/'), '/notes/week-3');
  rememberNotesPath('/notes');
  assert.equal(notesDestination('/'), '/notes');
});

test('a note keeps its place while another page is open, and starts from the top when opened from a list', () => {
  rememberNotesPath('/notes/note/a');
  keepNotePlace({ noteId: 'a', scroll: 400 });
  rememberNotesPath('/calendar');
  rememberNotesPath('/notes/note/a');
  assert.equal(notePlace('a')?.scroll, 400);
  keepNotePlace({ noteId: 'a', isMarkdown: true });
  assert.deepEqual(notePlace('a'), { noteId: 'a', scroll: 400, isMarkdown: true, cursor: null });
  rememberNotesPath('/notes');
  // The note being left still reports where it was.
  keepNotePlace({ noteId: 'a', scroll: 500 });
  rememberNotesPath('/notes/note/a');
  assert.equal(notePlace('a'), null);
});
