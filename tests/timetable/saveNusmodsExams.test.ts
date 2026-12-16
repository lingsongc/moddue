import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { ModuleRecord } from '../../src/shared/features/academic/domain/academicRecords';
import type { NewTask } from '../../src/shared/features/tasks/domain/task';
import { examSummary, saveNusmodsExams } from '../../src/shared/features/timetable/saveNusmodsExams';

const module = (id: string, code: string): { record: ModuleRecord } => ({ record: { schemaVersion: 1, appDataId: 'data', id, handbookId: 'handbook', code, name: null, colour: null } });
const exam = { code: 'CS2040S', date: '2026-11-27', startTime: '13:00', endTime: '15:00' };

function store() {
  const saved = new Map<string, NewTask>();
  return { saved, tasks: { load: async (id: string) => saved.get(id) ?? null, save: async (task: NewTask) => { saved.set(task.id, task); } } };
}

test('an exam becomes an exam task of its module with its start and end', async () => {
  const { saved, tasks } = store();
  await saveNusmodsExams([exam], [module('m1', 'CS2040S')], tasks);
  const [task] = [...saved.values()];
  assert.equal(task.title, 'CS2040S Final Exam');
  assert.equal(task.moduleId, 'm1');
  assert.equal(task.category, 'exam');
  assert.equal(task.start?.instant, '2026-11-27T05:00:00Z');
  assert.equal(task.deadline?.instant, '2026-11-27T07:00:00Z');
});

test('importing again never duplicates an exam or overwrites an edited one', async () => {
  const { saved, tasks } = store();
  await saveNusmodsExams([exam], [module('m1', 'CS2040S')], tasks);
  const [id] = [...saved.keys()];
  saved.set(id, { ...saved.get(id)!, title: 'My edited title' });
  await saveNusmodsExams([exam], [module('m1', 'CS2040S')], tasks);
  assert.equal(saved.size, 1);
  assert.equal(saved.get(id)?.title, 'My edited title');
});

test('an exam for a module that was not saved is left out', async () => {
  const { saved, tasks } = store();
  await saveNusmodsExams([exam], [module('m2', 'CS2100')], tasks);
  assert.equal(saved.size, 0);
});

test('the summary line shows the module, date and times', () => {
  assert.equal(examSummary(exam), 'CS2040S · Fri, 27 Nov 2026, 13:00–15:00');
});
