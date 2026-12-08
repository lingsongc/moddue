import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateCalendar, type CalendarEstimateInput } from '../../src/shared/features/handbooks/calendarEstimate';
import { academicPeriodsFor, schoolFor, schools } from '../../src/shared/features/handbooks/schools';

const university = (id: CalendarEstimateInput['school'], period: CalendarEstimateInput['period'], startingYear: number) =>
  estimateCalendar({ level: 'university', school: id, period, startingYear });
const polytechnic = (id: CalendarEstimateInput['school'], period: CalendarEstimateInput['period'], startingYear: number) =>
  estimateCalendar({ level: 'polytechnic', school: id, period, startingYear });
const weeks = (estimate: ReturnType<typeof estimateCalendar>) =>
  Object.fromEntries(estimate.specialWeeks.map(week => [week.kind, `${week.start}..${week.end}`]));

test('NUS dates match the published AY2026/27 calendar, including weeks that start on a Saturday', () => {
  const first = university('nus', 'semester-1', 2026);
  assert.deepEqual(first.handbook, { start: '2026-08-03', end: '2027-01-10' });
  assert.deepEqual(first.teaching, { start: '2026-08-10', end: '2026-12-05' });
  assert.deepEqual(weeks(first), { recess: '2026-09-19..2026-09-27', reading: '2026-11-14..2026-11-20', finals: '2026-11-21..2026-12-05' });
  const second = university('nus', 'semester-2', 2026);
  assert.deepEqual(second.handbook, { start: '2027-01-11', end: '2027-08-01' });
  assert.deepEqual(weeks(second), { recess: '2027-02-20..2027-02-28', reading: '2027-04-17..2027-04-23', finals: '2027-04-24..2027-05-08' });
  assert.equal(university('nus', 'semester-1', 2027).teaching.start, '2027-08-09');
  assert.equal(university('nus', 'semester-2', 2027).teaching.start, '2028-01-10');
});

test('NTU, SMU and SIT teaching weeks match their published calendars', () => {
  assert.deepEqual(weeks(university('ntu', 'semester-1', 2026)).recess, '2026-09-28..2026-10-04');
  assert.deepEqual(weeks(university('ntu', 'semester-2', 2026)).recess, '2027-03-01..2027-03-07');
  const smu = university('smu', 'semester-1', 2026);
  assert.equal(smu.teaching.start, '2026-08-17');
  assert.deepEqual(weeks(smu), { recess: '2026-10-05..2026-10-11', finals: '2026-11-23..2026-12-06' });
  assert.deepEqual(weeks(university('smu', 'semester-2', 2026)), { recess: '2027-03-01..2027-03-07', finals: '2027-04-19..2027-05-02' });
  assert.equal(university('smu', 'semester-1', 2027).teaching.start, '2027-08-16');
  assert.deepEqual(weeks(university('sit', 'trimester-1', 2025)), { recess: '2025-10-13..2025-10-19', finals: '2025-12-01..2025-12-14' });
  assert.deepEqual(weeks(university('sit', 'trimester-2', 2025)), { recess: '2026-02-16..2026-02-22', finals: '2026-04-06..2026-04-19' });
  assert.equal(university('sit', 'trimester-3', 2025).teaching.start, '2026-05-04');
  assert.equal(university('sit', 'trimester-1', 2026).teaching.start, '2026-08-31');
});

test('SUTD starts its academic year with Trimester 3 in September, with finals inside week 14', () => {
  const september = university('sutd', 'trimester-3', 2026);
  assert.deepEqual(september.teaching, { start: '2026-09-14', end: '2026-12-19' });
  assert.deepEqual(weeks(september), { recess: '2026-10-25..2026-11-01', finals: '2026-12-16..2026-12-19' });
  const january = university('sutd', 'trimester-1', 2026);
  assert.deepEqual(january.teaching, { start: '2027-01-25', end: '2027-05-01' });
  assert.deepEqual(weeks(january).recess, '2027-03-07..2027-03-14');
  assert.equal(university('sutd', 'trimester-2', 2026).teaching.start, '2027-05-17');
  assert.equal(university('sutd', 'trimester-1', 2028).teaching.start, '2029-01-22');
  assert.equal(university('sutd', 'trimester-2', 2028).teaching.start, '2029-05-14');
});

test('SUSS classes start on the second Monday, with a self-revision week before finals', () => {
  const january = university('suss', 'semester-2', 2026);
  assert.deepEqual(january.teaching, { start: '2027-01-11', end: '2027-04-25' });
  assert.deepEqual(weeks(january), { reading: '2027-04-05..2027-04-11', finals: '2027-04-12..2027-04-25' });
  const july = university('suss', 'semester-1', 2027);
  assert.deepEqual(july.teaching, { start: '2027-08-09', end: '2027-11-21' });
  assert.deepEqual(weeks(july), { reading: '2027-11-01..2027-11-07', finals: '2027-11-08..2027-11-21' });
});

test('secondary school and JC cover the calendar year with four terms and three holidays', () => {
  for (const level of ['secondary', 'jc'] as const) {
    const year = estimateCalendar({ level, school: 'others', period: null, startingYear: 2026 });
    assert.deepEqual(year.handbook, { start: '2026-01-01', end: '2026-12-31' });
    assert.deepEqual(year.teaching, { start: '2026-01-05', end: '2026-11-22' });
    assert.deepEqual(weeks(year), {
      'march-holidays': '2026-03-16..2026-03-22', 'june-holidays': '2026-06-01..2026-06-28', 'september-holidays': '2026-09-07..2026-09-13',
    });
  }
  const startsMonday = estimateCalendar({ level: 'secondary', school: 'others', period: null, startingYear: 2029 });
  assert.equal(startsMonday.teaching.start, '2029-01-08');
});

test('every period hands over to the next with no gap, and its weeks stay inside its Handbook', () => {
  for (const level of ['university', 'polytechnic'] as const) {
    for (const school of schools[level]) {
      const estimate = (period: CalendarEstimateInput['period'], startingYear: number) =>
        estimateCalendar({ level, school: school.id, period, startingYear });
      for (const cycle of school.cycles) {
        for (let year = 2025; year <= 2030; year++) {
          cycle.forEach((rule, index) => {
            const current = estimate(rule.id, year);
            const next = index + 1 < cycle.length ? estimate(cycle[index + 1].id, year) : estimate(cycle[0].id, year + 1);
            const dayAfter = new Date(`${current.handbook.end}T00:00:00Z`);
            dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
            assert.equal(dayAfter.toISOString().slice(0, 10), next.handbook.start, `${level} ${school.id} ${rule.id} ${year}`);
            assert.ok(current.handbook.start <= current.teaching.start && current.teaching.end <= current.handbook.end);
            current.specialWeeks.forEach((week, i) => {
              assert.ok(current.teaching.start <= week.start && week.end <= current.teaching.end);
              if (i > 0) assert.ok(current.specialWeeks[i - 1].end < week.start);
            });
          });
        }
      }
    }
  }
});

test('polytechnics start Semester 1 on the third Monday of April, after an orientation week, and Semester 2 in October', () => {
  for (const school of schools.polytechnic) {
    const first = polytechnic(school.id, 'semester-1', 2026);
    assert.deepEqual(first.handbook, { start: '2026-04-13', end: '2026-10-18' });
    assert.equal(first.teaching.start, '2026-04-20');
    const second = polytechnic(school.id, 'semester-2', 2026);
    assert.deepEqual(second.handbook, { start: '2026-10-19', end: '2027-04-11' });
    assert.equal(polytechnic(school.id, 'semester-1', 2027).teaching.start, '2027-04-19');
    assert.equal(polytechnic(school.id, 'semester-2', 2027).teaching.start, '2027-10-18');
  }
});

test('polytechnic breaks and examinations match their published calendars', () => {
  assert.deepEqual(weeks(polytechnic('nyp', 'semester-1', 2026)), { recess: '2026-06-15..2026-06-28', finals: '2026-08-17..2026-09-06' });
  assert.deepEqual(weeks(polytechnic('nyp', 'semester-2', 2027)), { recess: '2027-12-20..2028-01-02', finals: '2028-02-14..2028-03-05' });
  assert.deepEqual(weeks(polytechnic('tp', 'semester-1', 2026)), { recess: '2026-06-15..2026-06-28', finals: '2026-08-24..2026-09-04' });
  assert.deepEqual(weeks(polytechnic('tp', 'semester-2', 2026)), { recess: '2026-12-14..2027-01-03', finals: '2027-02-22..2027-03-05' });
  assert.deepEqual(weeks(polytechnic('sp', 'semester-1', 2026)), { recess: '2026-06-06..2026-06-28', finals: '2026-08-24..2026-09-04' });
  assert.deepEqual(weeks(polytechnic('sp', 'semester-2', 2027)), { recess: '2027-12-11..2028-01-02', finals: '2028-02-21..2028-03-03' });
  assert.deepEqual(weeks(polytechnic('np', 'semester-1', 2027)), { recess: '2027-06-07..2027-06-27', finals: '2027-08-23..2027-09-05' });
  assert.deepEqual(weeks(polytechnic('np', 'semester-2', 2027)), { recess: '2027-12-13..2028-01-02', finals: '2028-02-21..2028-03-05' });
  assert.deepEqual(weeks(polytechnic('rp', 'semester-1', 2026)), { recess: '2026-06-15..2026-06-28', finals: '2026-08-17..2026-09-01' });
  assert.deepEqual(weeks(polytechnic('rp', 'semester-2', 2026)), { recess: '2026-12-14..2027-01-03', finals: '2027-02-22..2027-03-09' });
});

test('schools use their own period names', () => {
  const labels = (level: 'university' | 'polytechnic', id: CalendarEstimateInput['school']) =>
    academicPeriodsFor(schoolFor(level, id)).map(period => period.label);
  assert.deepEqual(labels('university', 'smu'), ['Term 1', 'Term 2']);
  assert.deepEqual(labels('university', 'suss'), ['July Semester', 'January Semester']);
  assert.deepEqual(labels('university', 'sutd'), ['Trimester 1', 'Trimester 2', 'Trimester 3']);
  assert.deepEqual(labels('polytechnic', 'tp'), ['April Semester', 'October Semester']);
  assert.deepEqual(labels('polytechnic', 'nyp'), ['Semester 1', 'Semester 2']);
});
