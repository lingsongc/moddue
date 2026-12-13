// The open Handbook's saved timetable, with its modules and classes, refreshed whenever saved data changes.
import { useLocalQuery } from '../../data/localQueries';
import { academicRepository } from './data-access/academicStore';
import type { SavedTimetable } from './data-access/academicRepository';

export type LoadedTimetable = { status: 'loading' } | { status: 'failed' } | { status: 'loaded'; saved: SavedTimetable | null };

export function useSavedTimetable(): LoadedTimetable {
  const { query } = useLocalQuery(['timetable'], academicRepository.loadTimetable);
  return query.status === 'loaded' ? { status: 'loaded', saved: query.value } : query;
}
