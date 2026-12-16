// Weekly timetable layout: which days and hours the grid shows, and each class's place in its day row, with
// clashing classes split into side-by-side lanes; also the current day and time in the timetable's timezone.
import { fromDate, toCalendarDate } from '@internationalized/date';
import { weekdays, type ModuleDraft, type SessionDraft } from './timetableDraft';

export type TimetableBlock = { session: SessionDraft; module: ModuleDraft; lane: number; lanes: number };
export type TimetableDay = { day: string; blocks: TimetableBlock[] };
export type TimetableLayout = { startHour: number; endHour: number; days: TimetableDay[] };

const minimumStartHour = 10;
const minimumEndHour = 16;
const weekendDays = ['saturday', 'sunday'];

// The hours and weekend days come from every session, so the frame stays the same from week to week; only the shown
// sessions are placed.
export function timetableLayout(modules: ModuleDraft[], sessions: SessionDraft[], shown: SessionDraft[] = sessions): TimetableLayout {
  const timeSessions = (list: SessionDraft[]) => list.flatMap(session => {
    const module = modules.find(item => item.id === session.moduleId);
    const { start, end } = session;
    return module && weekdays.includes(session.day) && start !== null && end !== null && start < end
      ? [{ session, module, start, end }] : [];
  });
  const timed = timeSessions(sessions);
  const placed = shown === sessions ? timed : timeSessions(shown);
  const startHour = Math.min(minimumStartHour, ...timed.map(item => Math.floor(item.start / 60)));
  const endHour = Math.max(minimumEndHour, ...timed.map(item => Math.ceil(item.end / 60)));
  const days = weekdays
    .filter(day => !weekendDays.includes(day) || timed.some(item => item.session.day === day))
    .map(day => ({ day, blocks: assignLanes(placed.filter(item => item.session.day === day)) }));
  return { startHour, endHour, days };
}

// Today's date (YYYY-MM-DD) in the timetable's timezone.
export function timetableDate(timezone: string, at: Date): string {
  return toCalendarDate(fromDate(at, timezone)).toString();
}

// Today and the minute of the day at this instant in the timetable's timezone, where its classes are scheduled.
export function timetableClock(timezone: string, at: Date): { day: string; minutes: number } {
  const local = fromDate(at, timezone);
  const weekday = new Date(Date.UTC(local.year, local.month - 1, local.day)).getUTCDay();
  return { day: weekdays[(weekday + 6) % 7], minutes: local.hour * 60 + local.minute };
}

// Classes that overlap, directly or through a chain, form a cluster; each takes the first free lane and the
// cluster shares one lane count.
function assignLanes(items: { session: SessionDraft; module: ModuleDraft; start: number; end: number }[]): TimetableBlock[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || a.end - b.end);
  const blocks: TimetableBlock[] = [];
  let cluster: TimetableBlock[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    for (const block of cluster) block.lanes = laneEnds.length;
    blocks.push(...cluster);
    cluster = [];
    laneEnds = [];
  };
  for (const item of sorted) {
    if (cluster.length && item.start >= clusterEnd) flush();
    let lane = laneEnds.findIndex(end => end <= item.start);
    if (lane === -1) lane = laneEnds.push(item.end) - 1;
    else laneEnds[lane] = item.end;
    cluster.push({ session: item.session, module: item.module, lane, lanes: 1 });
    clusterEnd = cluster.length === 1 ? item.end : Math.max(clusterEnd, item.end);
  }
  flush();
  return blocks;
}
