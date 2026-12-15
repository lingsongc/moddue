import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { importParsingDraft, withoutModules } from '../../src/shared/features/timetable/importParsingDraft';
import type { ParsingDraft } from '../../src/shared/features/timetable/parsingDraft';
import type { ModuleDraft, SessionDraft } from '../../src/shared/features/timetable/timetableDraft';

type Slot = ParsingDraft['modules'][number]['slots'][number];
const slot = (change: Partial<Slot> = {}): Slot => ({
  weekday: 'MON', startTime: '10:00', endTime: '12:00', location: 'COM1-0208', sessionType: 'lecture', classNumber: '08', weekPattern: { kind: 'odd' }, ...change,
});
const draftOf = (...modules: ParsingDraft['modules']): ParsingDraft => ({ draftVersion: 1, modules });
const university = { level: 'university', modules: [] as ModuleDraft[], sessions: [] as SessionDraft[] };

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

test('school levels identify a subject by its title, even when only a code was read', () => {
  const school = { level: 'secondary', modules: [] as ModuleDraft[], sessions: [] as SessionDraft[] };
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
  const again = importParsingDraft(draft, { level: 'university', modules: first.modules, sessions: first.sessions });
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
  const reloaded = importParsingDraft(remaining, { level: 'university', modules: [savedModule], sessions: savedSessions });
  assert.deepEqual(reloaded.modules.map(item => item.code), ['MA1521']);
  assert.equal(reloaded.sessions.length, 1);
  assert.deepEqual(reloaded.sessions.map(item => item.moduleId), [reloaded.modules[0].id]);
  // Without shrinking the draft, the uncorrected Wednesday class would come back as a duplicate.
  const unshrunk = importParsingDraft(draft, { level: 'university', modules: [savedModule], sessions: savedSessions });
  assert.ok(unshrunk.sessions.some(item => item.day === 'wednesday'));
});

test('removing draft modules leaves the others and the draft version', () => {
  const first = { code: 'CS2030S', name: null, slots: [] };
  const second = { code: 'MA1521', name: null, slots: [] };
  assert.deepEqual(withoutModules(draftOf(first, second), [first]), draftOf(second));
});
