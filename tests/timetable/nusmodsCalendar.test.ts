import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateCalendar, type CalendarEstimateInput } from '../../src/shared/features/handbooks/calendarEstimate';
import { nusmodsAnchors } from '../../src/shared/features/handbooks/nusmodsCalendar';

// NUSMods' published Week 1 Mondays: semester 1 and semester 2 of each academic year.
const published: Record<string, [[number, number, number], [number, number, number]]> = {
  '2024/2025': [[2024, 8, 12], [2025, 1, 13]],
  '2025/2026': [[2025, 8, 11], [2026, 1, 12]],
  '2026/2027': [[2026, 8, 10], [2027, 1, 11]],
};
const calendar = (extra: object = {}) => ({
  ...Object.fromEntries(Object.entries(published).map(([year, [one, two]]) => [year, { '1': { start: one }, '2': { start: two } }])),
  ...extra,
});
const reply = (body: unknown, ok = true): typeof fetch => async () => ({ ok, json: async () => body }) as Response;
const nus = (period: CalendarEstimateInput['period'], startingYear: number): CalendarEstimateInput =>
  ({ level: 'university', school: 'nus', period, startingYear });

test('our NUS calculation agrees with every published Week 1 Monday', () => {
  for (const [year, [one, two]] of Object.entries(published)) {
    const startingYear = Number(year.slice(0, 4));
    const date = (tuple: number[]) => tuple.map((part, index) => index === 0 ? String(part) : String(part).padStart(2, '0')).join('-');
    assert.equal(estimateCalendar(nus('semester-1', startingYear)).teaching.start, date(one), year);
    assert.equal(estimateCalendar(nus('semester-2', startingYear)).teaching.start, date(two), year);
  }
});

test('a published Week 1 Monday moves the teaching period and the Handbook period with it', async () => {
  const anchors = await nusmodsAnchors(nus('semester-1', 2026), reply(calendar({ '2026/2027': { '1': { start: [2026, 8, 17] }, '2': { start: [2027, 1, 11] } } })));
  const estimate = estimateCalendar(nus('semester-1', 2026), anchors ?? {});
  assert.equal(estimate.handbook.start, '2026-08-10');
  assert.equal(estimate.teaching.start, '2026-08-17');
  assert.equal(estimate.handbook.end, '2027-01-10');
});

test('the second semester ends where the next academic year\'s orientation begins when NUSMods lists it', async () => {
  const anchors = await nusmodsAnchors(nus('semester-2', 2025), reply(calendar({ '2026/2027': { '1': { start: [2026, 8, 17] }, '2': { start: [2027, 1, 11] } } })));
  assert.equal(estimateCalendar(nus('semester-2', 2025), anchors ?? {}).handbook.end, '2026-08-09');
});

test('dates are calculated when NUSMods can\'t be used', async () => {
  const failures: typeof fetch[] = [
    async () => { throw new TypeError('offline'); },
    reply({}, false),
    reply('not a calendar'),
    reply(calendar({ '2026/2027': { '1': { start: [2026, 8, 11] }, '2': { start: [2027, 1, 11] } } })),
    reply({ '2025/2026': calendar()['2025/2026'] }),
  ];
  for (const send of failures) assert.equal(await nusmodsAnchors(nus('semester-1', 2026), send), null);
});

test('only NUS university semesters ask NUSMods', async () => {
  let asked = 0;
  const send: typeof fetch = async () => { asked += 1; return { ok: true, json: async () => calendar() } as Response; };
  const others: CalendarEstimateInput[] = [
    { level: 'university', school: 'ntu', period: 'semester-1', startingYear: 2026 },
    { level: 'university', school: 'nus', period: 'trimester-1' as never, startingYear: 2026 },
    { level: 'polytechnic', school: 'nus', period: 'semester-1', startingYear: 2026 },
    { level: 'jc', school: 'others', period: null, startingYear: 2026 },
  ];
  for (const input of others) assert.equal(await nusmodsAnchors(input, send), null);
  assert.equal(asked, 0);
});
