// The day calendar weeks start on: Monday, or Sunday when chosen. Remembered on this device.
import { devicePreference } from './devicePreference';

export type WeekStart = 'mon' | 'sun';

const preference = devicePreference<WeekStart>('moddue-week-start', ['mon', 'sun']);

export const setWeekStart = preference.set;
export const useWeekStart = preference.use;
