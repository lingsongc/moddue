// A test database with one Handbook holding modules "m" and "other", and the repositories notes work with.
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createAcademicRepository } from '../../src/shared/features/academic/data-access/academicRepository';
import { createMemoryContentStore } from '../../src/shared/features/files/data-access/attachmentContentStore';
import { createAttachmentRepository } from '../../src/shared/features/files/data-access/attachmentRepository';
import { createLinkRepository } from '../../src/shared/features/files/data-access/linkRepository';
import { createFolderRepository } from '../../src/shared/features/notes/data-access/folderRepository';
import { createNoteRepository } from '../../src/shared/features/notes/data-access/noteRepository';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { readLocalScope } from '../../src/shared/sync/localRecords';
import { createNoteTextStore } from '../../src/shared/sync/notes/noteTextStore';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import { createTestDriver } from './sqliteDriver';

let databases = 0;

export async function setupNotes() {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const name = `notes-${databases++}`;
  const options = { openDatabase: async () => db };
  const academic = createAcademicRepository(name, options);
  const { handbook } = await academic.saveHandbook({ id: 'handbook', name: 'Sample', educationLevel: 'university', studyYear: 2,
    academicPeriod: 'semester-1', academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: null, endDate: null,
    teachingPeriod: null, specialWeeks: [] }, 'timetable');
  const addModule = async (id: string) => (await academic.saveModule({ module: { schemaVersion: 1, id, appDataId: handbook.appDataId,
    handbookId: 'handbook', code: id, name: null, colour: 'sky' }, slots: [], removedSlots: [] })).module;
  const module = await addModule('m');
  await addModule('other');
  const contents = createMemoryContentStore();
  const files = createAttachmentRepository(contents, name, options);
  const scope = await readLocalScope(db);
  return { db, name, scope, academic, module, contents, files, folders: createFolderRepository(name, options), links: createLinkRepository(name, options),
    notes: createNoteRepository(name, options), text: createNoteTextStore(db),
    tasks: createTaskRepository(name, options), store: await createRecordDocumentStore(db, scope),
    pdf: (text = 'pdf bytes') => new Blob([text], { type: 'application/pdf' }) };
}
