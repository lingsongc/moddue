import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { importParsingDraft, withoutModules } from '../../src/shared/features/timetable/importParsingDraft';
import type { ParsingDraft } from '../../src/shared/features/timetable/parsingContract';
import type { ModuleDraft, SessionDraft } from '../../src/shared/features/timetable/timetableDraft';

type Slot = ParsingDraft['modules'][number]['slots'][number];
const slot = (change: Partial<Slot> = {}): Slot => ({
  weekday: 'MON', startTime: '10:00', endTime: '12:00', location: 'COM1-0208', sessionType: 'lecture', classNumber: '08', weekPattern: { kind: 'odd' }, ...change,
});
const draftOf = (...modules: ParsingDraft['modules']): ParsingDraft => ({ draftVersion: 1, modules });
const university = { level: 'university', institution: 'nus' as string | null, modules: [] as ModuleDraft[], sessions: [] as SessionDraft[] };

test('a module and its classes become editor drafts with the editor\'s own formats', () => {
  const result = importParsingDraft(draftOf({ code: 'CS2030S', name: 'Programming Methodology II', slots: [slot()] }), university);
  assert.equal(result.modules.length, 1);
  assert.deepEqual({ ...result.modules[0], id: undefined }, { id: undefined, code: 'CS2030S', title: 'Programming Methodology II', colour: null });
  assert.equal(result.sessions.length, 1);
  assert.deepEqual({ ...result.sessions[0], id: undefined }, {
    id: undefined, moduleId: result.modules[0].id, day: 'monday', start: 600, end: 720, location: 'COM1-0208',
    type: 'Lecture', group: '08', weeks: { kind: 'odd' },
  });
  assert.deepEqual(result.reviewIds, [result.modules[0].id]);
});

test('a class type the level offers is matched ignoring case, and any other type is kept as shown', () => {
  const result = importParsingDraft(draftOf({ code: 'CS2030S', name: null, slots: [slot({ sessionType: 'TUTORIAL' }), slot({ sessionType: 'Seminar', startTime: '13:00', endTime: '14:00' }), slot({ sessionType: null, startTime: '15:00', endTime: '16:00' })] }), university);
  assert.deepEqual(result.sessions.map(session => session.type), ['Tutorial', 'Seminar', '']);
});

test('a school\'s abbreviations become its own class types, and another school keeps them as shown', () => {
  const types = ['SEM', 'LEC/STU', 'des', 'PRJ', 'TUT', 'REC'];
  const slots = types.map((sessionType, i) => slot({ sessionType, startTime: `${10 + i}:00`, endTime: `${10 + i}:30` }));
  const ntu = importParsingDraft(draftOf({ code: 'SC2002', name: null, slots }), { ...university, institution: 'ntu' });
  assert.deepEqual(ntu.sessions.map(session => session.type), ['Seminar', 'Lecture', 'Design', 'Project', 'Tutorial', 'REC']);
  const other = importParsingDraft(draftOf({ code: 'CS2030S', name: null, slots }), { ...university, institution: 'others' });
  assert.deepEqual(other.sessions.map(session => session.type), ['SEM', 'LEC/STU', 'des', 'PRJ', 'Tutorial', 'REC']);
});

test('each school converts its own abbreviations', () => {
  const typesAt = (institution: string, types: string[]) => importParsingDraft(draftOf({ code: 'X1001', name: null, slots: types.map((sessionType, i) =>
    slot({ sessionType, startTime: `${10 + i}:00`, endTime: `${10 + i}:30` })) }), { ...university, institution }).sessions.map(session => session.type);
  assert.deepEqual(typesAt('nus', ['DLEC', 'PTUT', 'PLAB', 'WS', 'SEM', 'REC']), ['Lecture', 'Tutorial', 'Lab', 'Workshop', 'Seminar', 'Recitation']);
  assert.deepEqual(typesAt('nus', ['Laboratory', 'Sectional Teaching', 'Seminar-Style Module Class', 'Tutorial Type 2', 'Packaged Lecture']),
    ['Lab', 'Sectional', 'Seminar', 'Tutorial', 'Lecture']);
  assert.deepEqual(typesAt('sutd', ['LE', 'SC', 'studio', 'LA', 'RM']), ['Lecture', 'Classroom', 'Studio', 'Lab', 'Remedial']);
  assert.deepEqual(typesAt('sit', ['WRK', 'PRC', 'PRJ', 'SEM']), ['Workshop', 'Practical', 'Project', 'Seminar']);
  assert.deepEqual(typesAt('others', ['cca', 'LE']), ['CCA', 'LE']);
});

test('an NTU or SMU class fills the whole half-hour or hour blocks it is in, and other schools keep the times as read', () => {
  const times = [['09:30', '10:20'], ['08:15', '11:30'], ['12:00', '13:00'], ['22:45', '23:50']];
  const slots = times.map(([startTime, endTime], i) => slot({ weekday: (['MON', 'TUE', 'WED', 'THU'] as const)[i], startTime, endTime }));
  const timesAt = (institution: string) => importParsingDraft(draftOf({ code: 'X1001', name: null, slots }), { ...university, institution })
    .sessions.map(({ start, end }) => [start, end]);
  assert.deepEqual(timesAt('ntu'), [[570, 630], [480, 690], [720, 780], [1350, 1440]]);
  assert.deepEqual(timesAt('smu'), [[540, 660], [480, 720], [720, 780], [1320, 1440]]);
  assert.deepEqual(timesAt('nus'), [[570, 620], [495, 690], [720, 780], [1365, 1430]]);
});

test('school levels identify a subject by its title, even when only a code was read', () => {
  const school = { level: 'secondary', institution: null, modules: [] as ModuleDraft[], sessions: [] as SessionDraft[] };
  const result = importParsingDraft(draftOf({ code: null, name: 'Mathematics', slots: [] }, { code: 'ENG', name: null, slots: [] }), school);
  assert.deepEqual(result.modules.map(({ code, title }) => ({ code, title })), [{ code: '', title: 'Mathematics' }, { code: '', title: 'ENG' }]);
});

test('classes go into the existing module with the same code, and other modules are left alone', () => {
  const existing: ModuleDraft = { id: 'saved', code: 'cs2030s', title: '', colour: 'sky' };
  const other: ModuleDraft = { id: 'other', code: 'MA1521', title: '', colour: 'teal' };
  const result = importParsingDraft(draftOf({ code: 'CS2030S', name: null, slots: [slot()] }), { ...university, modules: [existing, other] });
  assert.equal(result.modules.length, 0);
  assert.equal(result.sessions[0].moduleId, 'saved');
  assert.deepEqual(result.reviewIds, ['saved']);
});

test('importing the same image again adds nothing', () => {
  const draft = draftOf({ code: 'CS2030S', name: null, slots: [slot(), slot({ weekday: 'WED' })] });
  const first = importParsingDraft(draft, university);
  const again = importParsingDraft(draft, { level: 'university', institution: null, modules: first.modules, sessions: first.sessions });
  assert.equal(again.modules.length + again.sessions.length, 0);
  assert.deepEqual(again.reviewIds, []);
});

test('the same class listed twice in one image is added once', () => {
  const result = importParsingDraft(draftOf({ code: 'CS2030S', name: null, slots: [slot(), slot()] }), university);
  assert.equal(result.sessions.length, 1);
});

test('classes whose weeks the image did not show are left without weeks, so they run every week', () => {
  const result = importParsingDraft(draftOf({ code: 'CS2030S', name: null, slots: [
    slot({ weekPattern: null }),
    slot({ weekPattern: { kind: 'selected', weeks: [1, 3, 5] }, startTime: '13:00', endTime: '14:00' }),
    slot({ weekPattern: { kind: 'all' }, startTime: '15:00', endTime: '16:00' }),
  ] }), university);
  assert.equal(result.sessions[0].weeks, undefined);
  assert.deepEqual(result.sessions[1].weeks, { kind: 'selected', weeks: [1, 3, 5] });
  assert.deepEqual(result.sessions[2].weeks, { kind: 'all' });
});

test('a university module with no code is added as read, for the review to correct', () => {
  const result = importParsingDraft(draftOf({ code: null, name: 'Mathematics', slots: [slot()] }), university);
  assert.deepEqual({ ...result.modules[0], id: undefined }, { id: undefined, code: '', title: 'Mathematics', colour: null });
  assert.equal(result.sessions.length, 1);
});

test('each reviewed module reports the draft modules it came from', () => {
  const first = { code: 'CS2030S', name: null, slots: [slot()] };
  const second = { code: 'MA1521', name: null, slots: [slot({ weekday: 'TUE' })] };
  const result = importParsingDraft(draftOf(first, second), university);
  const [a, b] = result.modules;
  assert.deepEqual(result.sources, { [a.id]: [first], [b.id]: [second] });
});

test('a corrected module that was saved stays saved after a reload, and only the rest returns for review', () => {
  const first = { code: 'CS2030S', name: null, slots: [slot(), slot({ weekday: 'WED', startTime: '14:00', endTime: '15:00' })] };
  const second = { code: 'MA1521', name: null, slots: [slot({ weekday: 'TUE' })] };
  const draft = draftOf(first, second);
  const imported = importParsingDraft(draft, university);
  // The user moved the Wednesday class to 15:00 and saved CS2030S only.
  const savedModule = imported.modules[0];
  const savedSessions = imported.sessions.filter(item => item.moduleId === savedModule.id).map(item => item.day === 'wednesday' ? { ...item, start: 900, end: 960 } : item);
  const remaining = withoutModules(draft, imported.sources[savedModule.id]);
  const reloaded = importParsingDraft(remaining, { level: 'university', institution: null, modules: [savedModule], sessions: savedSessions });
  assert.deepEqual(reloaded.modules.map(item => item.code), ['MA1521']);
  assert.equal(reloaded.sessions.length, 1);
  assert.deepEqual(reloaded.sessions.map(item => item.moduleId), [reloaded.modules[0].id]);
  // Without shrinking the draft, the uncorrected Wednesday class would come back as a duplicate.
  const unshrunk = importParsingDraft(draft, { level: 'university', institution: null, modules: [savedModule], sessions: savedSessions });
  assert.ok(unshrunk.sessions.some(item => item.day === 'wednesday'));
});

test('removing draft modules leaves the others and the draft version', () => {
  const first = { code: 'CS2030S', name: null, slots: [] };
  const second = { code: 'MA1521', name: null, slots: [] };
  assert.deepEqual(withoutModules(draftOf(first, second), [first]), draftOf(second));
});
