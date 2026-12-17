import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { ModuleRecord } from '../../src/shared/features/academic/domain/academicRecords';
import type { NewTask } from '../../src/shared/features/tasks/domain/task';
import { examSummary, importNusmodsLink, readNusmodsLink, saveNusmodsExams } from '../../src/shared/features/timetable/nusmodsImport';

const handbook = { academicYear: '2026/27', academicPeriod: 'semester-1' };
const lesson = (classNo: string, lessonType: string, day: string, startTime: string, endTime: string, venue = 'COM1-0208', weeks: unknown = [1, 2, 3]) =>
  ({ classNo, lessonType, day, startTime, endTime, venue, weeks, size: 40 });
const modules: Record<string, unknown> = {
  CS2102: { title: 'Database Systems', semesterData: [
    { semester: 2, timetable: [lesson('9', 'Lecture', 'Friday', '0800', '1000')] },
    { semester: 1, timetable: [
      lesson('1', 'Lecture', 'Monday', '1200', '1400', 'I3-LT38'),
      lesson('2', 'Lecture', 'Tuesday', '1200', '1400'),
      lesson('06', 'Tutorial', 'Wednesday', '1000', '1100', 'BIZ2-0201', [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]),
      lesson('07', 'Tutorial', 'Wednesday', '1100', '1200'),
    ] },
  ] },
  CS2100: { title: 'Computer Organisation', semesterData: [{ semester: 1, timetable: [
    lesson('1', 'Lecture', 'Monday', '1000', '1200'),
    lesson('3', 'Tutorial', 'Tuesday', '0900', '1000', 'COM1-0113'),
    lesson('4', 'Tutorial', 'Tuesday', '1000', '1100', 'COM1-0113'),
    lesson('5', 'Tutorial', 'Tuesday', '1100', '1200', 'COM1-0113'),
    lesson('2', 'Sectional Teaching', 'Thursday', '1400', '1500', 'E-Learn', { start: '2026-08-10', end: '2026-11-13' }),
    lesson('2', 'Sectional Teaching', 'Friday', '1400', '1500', 'E-Learn', [2, 4, 6]),
  ] }] },
};

function nusmods(answers: Record<string, unknown> = modules) {
  const requested: string[] = [];
  const send = (async (url: string) => {
    requested.push(String(url));
    const code = /modules\/(.+)\.json$/.exec(String(url))?.[1] ?? '';
    return code in answers ? Response.json(answers[code]) : new Response('Not found', { status: 404 });
  }) as typeof fetch;
  return { send, requested };
}
const slotsOf = (draft: { modules: { code: string | null; slots: { weekday: string; startTime: string; classNumber: string | null }[] }[] }) =>
  Object.fromEntries(draft.modules.map(module => [module.code, module.slots.map(slot => `${slot.weekday} ${slot.startTime} ${slot.classNumber}`)]));

test('a share link gives its semester and each module\'s chosen classes, without the hidden list', () => {
  const link = readNusmodsLink('https://nusmods.com/timetable/sem-2/share?CS2102=LEC:1,TUT:06&MA2104=&hidden=MA2104');
  assert.equal(link?.semester, 2);
  assert.deepEqual(link?.modules.map(item => item.code), ['CS2102', 'MA2104']);
  assert.deepEqual(link?.modules[0].picks, [{ type: 'LEC', classNo: '1' }, { type: 'TUT', classNo: '06' }]);
});

test('text that is not a NUSMods share link is not read as one', () => {
  for (const text of ['', 'CS2102=LEC:1', 'https://example.com/timetable/sem-1/share?CS2102=LEC:1',
    'https://nusmods.com/modules/CS2102', 'https://nusmods.com/timetable/sem-9/share?CS2102=LEC:1', 'https://nusmods.com/timetable/sem-1/share?hidden=CS2102']) {
    assert.equal(readNusmodsLink(text), null, text);
  }
});

test('a link imports each chosen class with its day, time, venue, type, number and weeks, from the Handbook\'s year', async () => {
  const { send, requested } = nusmods();
  const outcome = await importNusmodsLink('https://nusmods.com/timetable/sem-1/share?CS2102=LEC:1,TUT:06', handbook, send);
  assert.ok(outcome.ok);
  assert.deepEqual(requested, ['https://api.nusmods.com/v2/2026-2027/modules/CS2102.json']);
  assert.deepEqual(outcome.draft.modules, [{ code: 'CS2102', name: 'Database Systems', slots: [
    { weekday: 'MON', startTime: '12:00', endTime: '14:00', location: 'I3-LT38', sessionType: 'Lecture', classNumber: '1', weekPattern: { kind: 'selected', weeks: [1, 2, 3] } },
    { weekday: 'WED', startTime: '10:00', endTime: '11:00', location: 'BIZ2-0201', sessionType: 'Tutorial', classNumber: '06', weekPattern: { kind: 'selected', weeks: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] } },
  ] }]);
});

test('a TA module keeps only the classes the link names, and its code ends in (TA)', async () => {
  const { send } = nusmods();
  const outcome = await importNusmodsLink('https://nusmods.com/timetable/sem-1/share?CS2102=LEC:(0)&CS2100=TUT:(1,2)&ta=CS2100', handbook, send);
  assert.ok(outcome.ok);
  assert.deepEqual(slotsOf(outcome.draft), { CS2102: ['MON 12:00 1'], 'CS2100 (TA)': ['TUE 09:00 3', 'TUE 10:00 4'] });
});

test('an older TA link that lists its classes in the ta value is read the same way', async () => {
  const { send } = nusmods();
  const outcome = await importNusmodsLink('https://nusmods.com/timetable/sem-1/share?CS2100=LEC:1&ta=CS2100(TUT:3,TUT:5)', handbook, send);
  assert.ok(outcome.ok);
  assert.deepEqual(slotsOf(outcome.draft), { 'CS2100 (TA)': ['TUE 09:00 3', 'TUE 11:00 5'] });
});

test('outside TA, naming one lesson of a class by its details takes the whole class', async () => {
  const { send } = nusmods();
  const outcome = await importNusmodsLink('https://nusmods.com/timetable/sem-1/share?CS2100=SEC:(2|FRI|1400|1500|E-Learn|2_4_6)', handbook, send);
  assert.ok(outcome.ok);
  assert.deepEqual(slotsOf(outcome.draft), { CS2100: ['THU 14:00 2', 'FRI 14:00 2'] });
  assert.equal(outcome.draft.modules[0].slots[0].weekPattern, null);
});

test('a link for another semester, or a module NUSMods doesn\'t list, is refused with the reason', async () => {
  const { send, requested } = nusmods();
  assert.deepEqual(await importNusmodsLink('https://nusmods.com/timetable/sem-2/share?CS2102=LEC:9', handbook, send), { ok: false, failure: 'wrong_semester' });
  assert.equal(requested.length, 0);
  assert.deepEqual(await importNusmodsLink('https://nusmods.com/timetable/sem-1/share?CS9999=LEC:1', handbook, send), { ok: false, failure: 'not_offered', module: 'CS9999' });
  const onlyOtherSemester = nusmods({ CS2102: { title: 'Database Systems', semesterData: [{ semester: 2, timetable: [] }] } });
  assert.deepEqual(await importNusmodsLink('https://nusmods.com/timetable/sem-1/share?CS2102=LEC:1', handbook, onlyOtherSemester.send), { ok: false, failure: 'not_offered', module: 'CS2102' });
});

test('no connection, a NUSMods error or an answer of the wrong shape each give their own failure', async () => {
  const link = 'https://nusmods.com/timetable/sem-1/share?CS2102=LEC:1';
  const offline = (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch;
  assert.deepEqual(await importNusmodsLink(link, handbook, offline), { ok: false, failure: 'offline' });
  const down = (async () => new Response('', { status: 500 })) as typeof fetch;
  assert.deepEqual(await importNusmodsLink(link, handbook, down), { ok: false, failure: 'unavailable' });
  const odd = nusmods({ CS2102: { semesterData: [{ semester: 1, timetable: [{ classNo: '1' }] }] } });
  assert.deepEqual(await importNusmodsLink(link, handbook, odd.send), { ok: false, failure: 'unreadable' });
});

test('a module with an exam in the Handbook\'s semester gives its date and times in Singapore', async () => {
  const withExams = { CS2102: { ...modules.CS2102 as object, semesterData: [
    { semester: 1, timetable: [lesson('1', 'Lecture', 'Monday', '1200', '1400')], examDate: '2026-11-27T05:00:00.000Z', examDuration: 120 },
    { semester: 2, timetable: [], examDate: '2027-04-25T05:00:00.000Z', examDuration: 90 },
  ] }, CS2100: { title: 'Computer Organisation', semesterData: [{ semester: 1, timetable: [lesson('1', 'Lecture', 'Monday', '1000', '1200')] }] } };
  const outcome = await importNusmodsLink('https://nusmods.com/timetable/sem-1/share?CS2102=LEC:1&CS2100=LEC:1', handbook, nusmods(withExams).send);
  assert.ok(outcome.ok);
  assert.deepEqual(outcome.exams, [{ code: 'CS2102', date: '2026-11-27', startTime: '13:00', endTime: '15:00' }], 'no exam is listed for the module without one');
});

test('an exam with no length lasts two hours, and one never runs past midnight', async () => {
  const exams = (examDate: string, examDuration?: number | null) => ({ CS2102: { title: 'Database Systems', semesterData: [
    { semester: 1, timetable: [lesson('1', 'Lecture', 'Monday', '1200', '1400')], examDate, examDuration }] } });
  const link = 'https://nusmods.com/timetable/sem-1/share?CS2102=LEC:1';
  const noLength = await importNusmodsLink(link, handbook, nusmods(exams('2026-11-27T01:00:00.000Z', null)).send);
  assert.ok(noLength.ok);
  assert.equal(noLength.exams[0].endTime, '11:00');
  const late = await importNusmodsLink(link, handbook, nusmods(exams('2026-11-27T14:00:00.000Z', 180)).send);
  assert.ok(late.ok);
  assert.deepEqual([late.exams[0].startTime, late.exams[0].endTime], ['22:00', '23:59']);
});

test('a TA module and an unreadable exam date give no exam', async () => {
  const exams = { CS2102: { title: 'Database Systems', semesterData: [{ semester: 1, timetable: [lesson('1', 'Lecture', 'Monday', '1200', '1400')], examDate: '2026-11-27T05:00:00.000Z', examDuration: 120 }] },
    CS2100: { title: 'Computer Organisation', semesterData: [{ semester: 1, timetable: [lesson('1', 'Lecture', 'Monday', '1000', '1200')], examDate: 'soon' }] } };
  const outcome = await importNusmodsLink('https://nusmods.com/timetable/sem-1/share?CS2102=LEC:1&CS2100=LEC:1&ta=CS2102', handbook, nusmods(exams).send);
  assert.ok(outcome.ok);
  assert.deepEqual(outcome.exams, []);
});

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
