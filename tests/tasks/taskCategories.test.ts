import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { taskCategoriesFor, taskCategoryLabel } from '../../src/shared/features/tasks/domain/task';

const labels = (level: string | null) => taskCategoriesFor(level).map(category => category.label);

test('each education level offers its own task types, in the master list order', () => {
  assert.deepEqual(labels('university'), ['Assignment', 'Quiz', 'Exam', 'Tutorial', 'Admin']);
  assert.deepEqual(labels('secondary'), ['Homework', 'Quiz', 'Exam', 'Admin']);
});

test('without a Handbook every task type is offered', () => {
  assert.deepEqual(labels(null), ['Assignment', 'Homework', 'Quiz', 'Exam', 'Tutorial', 'Admin']);
});

test('task types show their label, and unknown types show their ID', () => {
  assert.equal(taskCategoryLabel('homework'), 'Homework');
  assert.equal(taskCategoryLabel('project'), 'project');
  assert.equal(taskCategoryLabel('event'), 'event');
});
