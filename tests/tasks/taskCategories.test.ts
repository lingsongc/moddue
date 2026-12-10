import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { taskCategoriesFor } from '../../src/shared/features/tasks/domain/task';

const labels = (level: string | null) => taskCategoriesFor(level).map(category => category.label);

test('each education level offers its own task types, in the master list order', () => {
  assert.deepEqual(labels('university'), ['Assignment', 'Quiz', 'Exam', 'Tutorial', 'Admin', 'Event']);
  assert.deepEqual(labels('polytechnic'), ['Assignment', 'Quiz', 'Exam', 'Tutorial', 'Admin', 'Event']);
  assert.deepEqual(labels('jc'), ['Quiz', 'Exam', 'Tutorial', 'Homework', 'Admin', 'Event']);
  assert.deepEqual(labels('secondary'), ['Quiz', 'Exam', 'Homework', 'Admin', 'Event']);
});

test('without a Handbook every task type is offered', () => {
  assert.deepEqual(labels(null), ['Assignment', 'Quiz', 'Exam', 'Tutorial', 'Homework', 'Admin', 'Event']);
});
