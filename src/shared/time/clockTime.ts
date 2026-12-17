// Converts between the app's three forms of a time of day: minutes after midnight, "HH:MM" text and React Aria's Time.
import { parseTime, Time } from '@internationalized/date';

type TimeValue = { hour: number; minute: number };

// 24:00 is the end of the day, used only as the end of a class that runs to midnight; 23:59 is the day's last minute.
export const endOfDay = 24 * 60;
export const lastMinute = endOfDay - 1;

export function minutesToClock(minutes: number): string {
  if (minutes === endOfDay) return '24:00';
  return timeToClock(minutesToTime(minutes));
}

export function clockToMinutes(clock: string): number {
  if (clock === '24:00') return endOfDay;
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
