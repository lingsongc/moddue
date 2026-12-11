// Academic data that pages show: a query loaded from the academic repository and reloaded whenever academic records
// change, and the open Handbook's saved timetable, with its modules and classes, built on it.
import { useEffect, useState } from 'react';
import { academicRepository } from './data-access/academicStore';
import type { SavedTimetable } from './data-access/academicRepository';

export type AcademicQuery<T> = { status: 'loading' } | { status: 'failed' } | { status: 'loaded'; value: T };
export type LoadedTimetable = { status: 'loading' } | { status: 'failed' } | { status: 'loaded'; saved: SavedTimetable | null };

// load must keep its identity between renders, such as a repository method.
export function useAcademicQuery<T>(load: () => Promise<T>): AcademicQuery<T> {
  const [query, setQuery] = useState<AcademicQuery<T>>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    const reload = () => load().then(
      value => { if (active) setQuery({ status: 'loaded', value }); },
      () => { if (active) setQuery({ status: 'failed' }); },
    );
    void reload();
    const unsubscribe = academicRepository.subscribe(reload);
    return () => { active = false; unsubscribe(); };
  }, [load]);
  return query;
}

export function useSavedTimetable(): LoadedTimetable {
  const query = useAcademicQuery(academicRepository.loadTimetable);
  return query.status === 'loaded' ? { status: 'loaded', saved: query.value } : query;
}
