import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as v from 'valibot';
import {
  handbookRecordSchema, moduleRecordSchema, slotRecordSchema,
} from '../../src/shared/features/academic/domain/academicRecords';

const base = { schemaVersion: 1, id: 'record', appDataId: 'workspace' } as const;
const handbook = { ...base, name: 'AY2026/27 Semester 1', educationLevel: 'university', studyYear: 2, academicPeriod: 'semester-1', academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: '2026-08-03', endDate: '2026-12-05', teachingPeriod: null, specialWeeks: [] };
const module = { ...base, handbookId: 'handbook', code: 'CS2040S', name: null, colour: 'sky' };
const slot = {
  ...base, timetableId: 'timetable', moduleId: 'module', weekday: 'MON', startTime: '10:00', endTime: '12:00', timezone: 'Asia/Singapore',
  location: null, sessionType: 'Lecture', classNumber: null, weekPattern: { kind: 'all' },
};

test('a module needs a code or a name, and either alone is enough', () => {
  assert.ok(v.is(moduleRecordSchema, module));
  assert.ok(v.is(moduleRecordSchema, { ...module, code: null, name: 'Mathematics' }));
  assert.equal(v.is(moduleRecordSchema, { ...module, code: null, name: null }), false);
  assert.equal(v.is(moduleRecordSchema, { ...module, code: '  ' }), false);
});

test('a class must end after it starts, on a real weekday, in a real timezone', () => {
  assert.ok(v.is(slotRecordSchema, slot));
  assert.equal(v.is(slotRecordSchema, { ...slot, endTime: '10:00' }), false);
  assert.ok(v.is(slotRecordSchema, { ...slot, endTime: '24:00' }));
  assert.equal(v.is(slotRecordSchema, { ...slot, startTime: '24:00', endTime: '24:00' }), false);
  assert.equal(v.is(slotRecordSchema, { ...slot, endTime: '24:01' }), false);
  assert.equal(v.is(slotRecordSchema, { ...slot, weekday: 'monday' }), false);
  assert.equal(v.is(slotRecordSchema, { ...slot, timezone: 'Mars/Olympus' }), false);
  assert.equal(v.is(slotRecordSchema, { ...slot, startTime: '24:00' }), false);
});

test('week patterns are all, odd, even, unknown or a list of distinct positive weeks', () => {
  for (const weekPattern of [null, { kind: 'odd' }, { kind: 'selected', weeks: [1, 3, 13] }]) assert.ok(v.is(slotRecordSchema, { ...slot, weekPattern }));
  for (const weekPattern of [{ kind: 'selected', weeks: [] }, { kind: 'selected', weeks: [2, 2] }, { kind: 'selected', weeks: [0] }, { kind: 'weekly' }]) {
    assert.equal(v.is(slotRecordSchema, { ...slot, weekPattern }), false);
  }
});

test('Handbook dates must be real and in order', () => {
  assert.ok(v.is(handbookRecordSchema, handbook));
  assert.ok(v.is(handbookRecordSchema, { ...handbook, startDate: null, endDate: null }));
  assert.equal(v.is(handbookRecordSchema, { ...handbook, startDate: '2026-02-30' }), false);
  assert.equal(v.is(handbookRecordSchema, { ...handbook, endDate: '2026-08-02', teachingPeriod: null, specialWeeks: [] }), false);
});

test('records reject fields the schema does not define', () => {
  assert.equal(v.is(moduleRecordSchema, { ...module, nickname: 'DSA' }), false);
});

test('a teaching period lies inside the Handbook period and its special weeks inside it', () => {
  const calendar = {
    ...handbook, endDate: '2027-01-10', teachingPeriod: { start: '2026-08-10', end: '2026-12-05' },
    specialWeeks: [
      { kind: 'recess', start: '2026-09-19', end: '2026-09-27' },
      { kind: 'finals', start: '2026-11-21', end: '2026-12-05' },
    ],
  };
  assert.ok(v.is(handbookRecordSchema, calendar));
  assert.equal(v.is(handbookRecordSchema, { ...calendar, teachingPeriod: { start: '2026-07-27', end: '2026-12-05' } }), false);
  assert.equal(v.is(handbookRecordSchema, { ...calendar, teachingPeriod: { start: '2026-12-05', end: '2026-08-10' } }), false);
  assert.equal(v.is(handbookRecordSchema, { ...calendar, teachingPeriod: null }), false);
  assert.equal(v.is(handbookRecordSchema, { ...calendar, specialWeeks: [{ kind: 'reading', start: '2026-12-01', end: '2026-12-12' }] }), false);
});

test('special weeks are known kinds, each once, in order and not overlapping', () => {
  const calendar = { ...handbook, teachingPeriod: { start: '2026-08-10', end: '2026-12-05' } };
  const recess = { kind: 'recess', start: '2026-09-19', end: '2026-09-27' };
  const reading = { kind: 'reading', start: '2026-11-14', end: '2026-11-20' };
  assert.ok(v.is(handbookRecordSchema, { ...calendar, specialWeeks: [recess, reading] }));
  assert.equal(v.is(handbookRecordSchema, { ...calendar, specialWeeks: [reading, recess] }), false);
  assert.equal(v.is(handbookRecordSchema, { ...calendar, specialWeeks: [recess, { ...recess, start: '2026-10-01', end: '2026-10-07' }] }), false);
  assert.equal(v.is(handbookRecordSchema, { ...calendar, specialWeeks: [recess, { ...reading, start: '2026-09-27' }] }), false);
  assert.equal(v.is(handbookRecordSchema, { ...calendar, specialWeeks: [{ ...recess, kind: 'orientation' }] }), false);
});

test('Handbooks accept each education level the setup offers', () => {
  for (const educationLevel of ['secondary', 'jc', 'polytechnic', 'university']) {
    assert.ok(v.is(handbookRecordSchema, { ...handbook, educationLevel }));
  }
  assert.equal(v.is(handbookRecordSchema, { ...handbook, educationLevel: 'ite' }), false);
});
