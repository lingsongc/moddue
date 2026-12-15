// Converts between the app's three forms of a time of day: minutes after midnight, "HH:MM" text and React Aria's Time.
import { parseTime, Time } from '@internationalized/date';

type TimeValue = { hour: number; minute: number };

export function minutesToClock(minutes: number): string {
  return timeToClock(minutesToTime(minutes));
}

export function clockToMinutes(clock: string): number {
  return timeToMinutes(parseTime(clock));
}

export function timeToClock(time: TimeValue): string {
  return new Time(time.hour, time.minute).toString().slice(0, 5);
}

export function minutesToTime(minutes: number): Time {
  return new Time(Math.floor(minutes / 60), minutes % 60);
}

export function timeToMinutes(time: TimeValue): number {
  return time.hour * 60 + time.minute;
}
