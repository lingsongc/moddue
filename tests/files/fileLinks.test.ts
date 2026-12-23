import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkChoices } from '../../src/shared/features/files/fileLinks';
import type { EntryListData } from '../../src/shared/features/entries/taskList';

const module = (id: string, code: string) => ({ schemaVersion: 1 as const, id, appDataId: 'd', handbookId: 'h', code, name: null, colour: 'sky' as const });
const task = (id: string, title: string, moduleId: string | null, status: 'pending' | 'done' = 'pending') => ({
  record: { schemaVersion: 1 as const, id, appDataId: 'd', title, moduleId, category: 'assignment' as const, status, deadline: null }, createdAt: 1 });
const event = (id: string, title: string, moduleId: string | null) => ({
  record: { schemaVersion: 1 as const, id, appDataId: 'd', title, moduleId, when: { allDay: true as const, startDate: '2026-06-12', endDate: '2026-06-12' } }, createdAt: 1 });
const data = {
  modules: [module('m', 'CS2040S'), module('n', 'MA1521')],
  tasks: [task('t1', 'Problem set', 'n'), task('t2', 'Assignment 2', 'm', 'done'), task('t3', 'Essay', null)],
  events: [event('e1', 'Talk', 'm')],
} as unknown as EntryListData;
const note = (id: string, title: string, moduleId: string | null) => ({ schemaVersion: 1 as const, id, appDataId: 'd', title, moduleId, folderId: null });
const notes = [note('n1', 'Lecture 3', 'm'), note('n2', '', null), note('n3', 'From another Handbook', 'elsewhere')];

test('tasks, events and notes in the file’s own module come first, then the rest by title, done tasks included', () => {
  assert.deepEqual(linkChoices(data, notes, 'm').map(item => [item.label, item.detail, item.source]), [
    ['Assignment 2', 'CS2040S · Task', { type: 'task', id: 't2' }],
    ['Lecture 3', 'CS2040S · Note', { type: 'note', id: 'n1' }],
    ['Talk', 'CS2040S · Event', { type: 'event', id: 'e1' }],
    ['Essay', 'General · Task', { type: 'task', id: 't3' }],
    ['Problem set', 'MA1521 · Task', { type: 'task', id: 't1' }],
    ['Untitled', 'General · Note', { type: 'note', id: 'n2' }],
  ]);
  assert.equal(linkChoices(data, notes, null)[0].label, 'Essay');
});
