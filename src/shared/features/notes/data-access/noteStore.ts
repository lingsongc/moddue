// The app-wide note, folder, note text and version stores and the mover for several items, sharing the page's database.
// Saved text is announced on its own channel, because a change to the main database reloads every screen; its messages
// carry only the note's ID.
import { appDatabase, appDatabaseName } from '../../../data/appDatabase';
import { notifyChange, subscribeToChanges } from '../../../data/changeNotifications';
import { databaseThrough } from '../../../data/sqlite/managedDatabase';
import { createNoteTextStore } from '../../../sync/notes/noteTextStore';
import { createNoteVersionStore } from '../../../sync/notes/noteVersionStore';
import { createItemMover } from '../moveItems';
import { createFolderRepository } from './folderRepository';
import { createNoteRepository } from './noteRepository';

const noteTextChannel = 'moddue:note-text';

export const folderRepository = createFolderRepository(appDatabaseName, { managedDatabase: appDatabase });
export const noteRepository = createNoteRepository(appDatabaseName, { managedDatabase: appDatabase });
export const itemMover = createItemMover(appDatabase, appDatabaseName);
export const noteTextStore = createNoteTextStore(databaseThrough(appDatabase));
export const noteVersionStore = createNoteVersionStore(databaseThrough(appDatabase));

export const announceNoteText = (noteId: string) => notifyChange(noteTextChannel, noteId);
export const onNoteTextChange = (listener: (noteId: string) => void) => subscribeToChanges(noteTextChannel, listener);
