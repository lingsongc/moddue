// How many lines of tasks and events a calendar day can show, and which of a week's entries they hold.

// A wide week can grow to its minimum, so its grid scrolls instead of showing less.
const minimumLines = { wide: 3, narrow: 1 };

/**
 * The sizes come from CalendarMonth.module.css: the height the week rows share, one chip line with its gap, and a day's
 * date row with its padding. They are null until the grid is measured.
 */
export function dayCapacity(measured: { height: number; line: number; space: number } | null, weeks: number, size: keyof typeof minimumLines): number {
  const lines = measured ? Math.floor((measured.height / weeks - measured.space) / measured.line) : 0;
  return Math.max(minimumLines[size], lines);
}

/** A crowded day keeps its last line for "+N more". The lane limit is the week's, so an event is shown on all its days or none. */
export function fitWeek(days: { lanes: number; tasks: number }[], capacity: number): { laneLimit: number; shownTasks: number[] } {
  const laneLimit = days.some(({ lanes, tasks }) => lanes + tasks > capacity) ? capacity - 1 : capacity;
  return { laneLimit, shownTasks: days.map(({ lanes, tasks }) =>
    lanes > laneLimit || lanes + tasks > capacity ? Math.max(0, capacity - 1 - Math.min(lanes, laneLimit)) : tasks) };
}
