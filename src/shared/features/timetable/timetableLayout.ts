// Weekly timetable layout: which days and hours the grid shows, and each class's place in its day row, with
// clashing classes split into side-by-side lanes; also the current day and time in the timetable's timezone.
import { fromDate, toCalendarDate } from '@internationalized/date';
import { weekdays, type ModuleDraft, type ClassDraft } from './timetableDraft';

export type TimetableBlock = { classDraft: ClassDraft; module: ModuleDraft; lane: number; lanes: number };
export type TimetableDay = { day: string; blocks: TimetableBlock[] };
export type TimetableLayout = { startHour: number; endHour: number; days: TimetableDay[] };

const defaultStartHour = 9;
const defaultHours = 8;
const weekendDays = ['saturday', 'sunday'];

type LayoutOptions = {
  /** The classes placed; every class by default. */
  shown?: ClassDraft[];
  /** The classes the hours are read from; every class by default. */
  hoursFrom?: ClassDraft[];
  /** The fewest hours to show, widening the day toward the morning when it is late; no minimum by default. */
  minimumHours?: number;
};

// Saturday and Sunday appear only when a shown class falls on them. The hours are the whole hours around
// the classes in `hoursFrom`; with none they are 09:00 to 17:00. With a minimum, a shorter day is widened to it with
// the window kept as near 09:00 as the classes allow, so a late exam leaves its empty hours in the morning.
export function timetableLayout(modules: ModuleDraft[], classes: ClassDraft[], { shown = classes, hoursFrom = classes, minimumHours = 0 }: LayoutOptions = {}): TimetableLayout {
  const timedClasses = (list: ClassDraft[]) => list.flatMap(classDraft => {
    const module = modules.find(item => item.id === classDraft.moduleId);
    const { start, end } = classDraft;
    return module && weekdays.includes(classDraft.day) && start !== null && end !== null && start < end
      ? [{ classDraft, module, start, end }] : [];
  });
  const timed = timedClasses(classes);
  const placed = shown === classes ? timed : timedClasses(shown);
  const { startHour, endHour } = hoursAround(hoursFrom === classes ? timed : timedClasses(hoursFrom), minimumHours);
  const days = weekdays
    .filter(day => !weekendDays.includes(day) || placed.some(item => item.classDraft.day === day))
    .map(day => ({ day, blocks: assignLanes(placed.filter(item => item.classDraft.day === day)) }));
  return { startHour, endHour, days };
}

function hoursAround(items: { start: number; end: number }[], minimumHours: number): { startHour: number; endHour: number } {
  if (!items.length) return { startHour: defaultStartHour, endHour: defaultStartHour + Math.max(minimumHours, defaultHours) };
  const first = Math.floor(Math.min(...items.map(item => item.start)) / 60);
  const last = Math.ceil(Math.max(...items.map(item => item.end)) / 60);
  if (last - first >= minimumHours) return { startHour: first, endHour: last };
  const startHour = Math.max(0, Math.min(Math.max(defaultStartHour, last - minimumHours), first, 24 - minimumHours));
  return { startHour, endHour: startHour + minimumHours };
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
function assignLanes(items: { classDraft: ClassDraft; module: ModuleDraft; start: number; end: number }[]): TimetableBlock[] {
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
    cluster.push({ classDraft: item.classDraft, module: item.module, lane, lanes: 1 });
    clusterEnd = cluster.length === 1 ? item.end : Math.max(clusterEnd, item.end);
  }
  flush();
  return blocks;
}
