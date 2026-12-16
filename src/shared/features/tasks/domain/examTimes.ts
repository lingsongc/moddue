// Exam time rules: the end defaults to two hours after the start, and an exam ends on the day it starts.
import { clockToMinutes, minutesToClock } from '../../../time/clockTime';

const defaultExamMinutes = 120;
const lastMinute = 23 * 60 + 59;

/** The end an exam gets when only its start is known: two hours later, never past 23:59. */
export function defaultExamEnd(startTime: string): string {
  return minutesToClock(Math.min(clockToMinutes(startTime) + defaultExamMinutes, lastMinute));
}

/** Why the start and end ("HH:MM") can't be an exam, or null when they can. */
export function examTimesError(startTime: string, endTime: string): string | null {
  return clockToMinutes(endTime) > clockToMinutes(startTime) ? null : 'The end must be after the start.';
}
