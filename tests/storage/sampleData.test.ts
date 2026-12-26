import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CalendarDate } from '@internationalized/date';
import { seedSampleData } from '../../seed/sampleData';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { createManagedDatabase } from '../../src/shared/data/sqlite/managedDatabase';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createAcademicRepository } from '../../src/shared/features/academic/data-access/academicRepository';
import { createNoteRepository } from '../../src/shared/features/notes/data-access/noteRepository';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { createTestDriver } from '../helpers/sqliteDriver';

test('the sample data saves on any day of the week, once', async () => {
  for (const today of [new CalendarDate(2026, 12, 28), new CalendarDate(2027, 8, 1)]) {
    const database = createDatabase(createTestDriver());
    await migrateDatabase(database);
    const managedDatabase = createManagedDatabase(async () => database);
    const options = { managedDatabase };

    assert.equal(await seedSampleData(managedDatabase, 'seed-test', today), 'added');
    assert.equal(await seedSampleData(managedDatabase, 'seed-test', today), 'exists');

    const academic = createAcademicRepository('seed-test', options);
    assert.equal((await academic.listHandbooks()).length, 1);
    assert.equal((await academic.loadTimetable())?.slots.length, 10);
    const tasks = createTaskRepository('seed-test', options);
    assert.equal((await tasks.list()).tasks.length, 18);
    assert.deepEqual(await tasks.unconfirmedSaves(), []);
    assert.equal((await createNoteRepository('seed-test', options).list()).length, 7);
    await managedDatabase.close();
  }
});
