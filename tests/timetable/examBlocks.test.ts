import assert from 'node:assert/strict';
import { test } from 'node:test';
import { academicWeeks } from '../../src/shared/features/timetable/academicWeeks';
import { examBlocksFor, examTaskId } from '../../src/shared/features/timetable/examBlocks';
import { createDeadline, type TaskRecord } from '../../src/shared/features/tasks/domain/task';

const weeks = academicWeeks({
  teachingPeriod: { start: '2026-08-10', end: '2026-12-05' },
  specialWeeks: [{ kind: 'finals', start: '2026-11-28', end: '2026-12-05' }],
});
const examWeek = weeks.find(week => week.kind === 'exam')!;
const teachingWeek = weeks[0];
const exam = (fields: Partial<TaskRecord> = {}): TaskRecord => ({
  schemaVersion: 1, appDataId: 'data', id: 'exam-1', title: 'CS2040S Final', moduleId: 'cs2040s', category: 'exam', status: 'pending',
  start: createDeadline('2026-12-01', '09:00', 'Asia/Singapore'), deadline: createDeadline('2026-12-01', '11:00', 'Asia/Singapore'), ...fields });

test('an exam appears in its own week on its day and times', () => {
  const [block] = examBlocksFor([exam()], examWeek);
  assert.equal(block.day, 'tuesday');
  assert.equal(block.start, 9 * 60);
  assert.equal(block.end, 11 * 60);
  assert.equal(block.moduleId, 'cs2040s');
  assert.equal(examTaskId(block.id), 'exam-1');
  assert.deepEqual(examBlocksFor([exam()], teachingWeek), []);
});

test('an exam that ends on a later day runs to midnight on its first day', () => {
  const [block] = examBlocksFor([exam({ deadline: createDeadline('2026-12-02', '01:00', 'Asia/Singapore') })], examWeek);
  assert.equal(block.end, 24 * 60);
});

test('an exam keeps the day it was entered on when the viewer is in another timezone', () => {
  const evening = exam({ start: createDeadline('2026-12-01', '00:30', 'Asia/Singapore'), deadline: createDeadline('2026-12-01', '02:30', 'Asia/Singapore') });
  const [block] = examBlocksFor([evening], examWeek);
  assert.equal(block.day, 'tuesday');
  assert.equal(block.start, 30);
});

test('exams without a start, without a module or of another type are not shown', () => {
  assert.deepEqual(examBlocksFor([exam({ start: undefined }), exam({ moduleId: null }), exam({ category: 'quiz' })], examWeek), []);
});

test('an exam on the Saturday before the exam weeks shows in the Reading week it falls in', () => {
  const saturday = exam({ start: createDeadline('2026-11-28', '09:00', 'Asia/Singapore'), deadline: createDeadline('2026-11-28', '11:00', 'Asia/Singapore') });
  const reading = weeks.find(week => week.kind === 'reading')!;
  assert.equal(examBlocksFor([saturday], reading).length, 1);
  assert.equal(examBlocksFor([saturday], reading)[0].day, 'saturday');
});
