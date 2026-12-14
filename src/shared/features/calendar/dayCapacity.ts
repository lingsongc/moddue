// How many lines of tasks and events a calendar day can show, and which of a week's entries they hold.

// The sizes match CalendarMonth.module.css: one line is a chip and the gap after it, and the space is the date row with
// the cell's padding. A wide week can grow to its minimum, so its grid scrolls instead of showing less.
const sizes = {
  wide: { line: 22, space: 40, minimum: 3 },
  narrow: { line: 20, space: 34, minimum: 1 },
};

/** `gridHeight` is the height shared by the week rows. */
export function dayCapacity(gridHeight: number, weeks: number, size: keyof typeof sizes): number {
  const { line, space, minimum } = sizes[size];
  return Math.max(minimum, Math.floor((gridHeight / weeks - space) / line));
}

/** A crowded day keeps its last line for "+N more". The lane limit is the week's, so an event is shown on all its days or none. */
export function fitWeek(days: { lanes: number; tasks: number }[], capacity: number): { laneLimit: number; shownTasks: number[] } {
  const laneLimit = days.some(({ lanes, tasks }) => lanes + tasks > capacity) ? capacity - 1 : capacity;
  return { laneLimit, shownTasks: days.map(({ lanes, tasks }) =>
    lanes > laneLimit || lanes + tasks > capacity ? Math.max(0, capacity - 1 - Math.min(lanes, laneLimit)) : tasks) };
}
