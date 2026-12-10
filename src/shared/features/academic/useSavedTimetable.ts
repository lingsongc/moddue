// The open Handbook's saved timetable, with its modules and classes, reloaded whenever academic records change.
import { useEffect, useState } from 'react';
import { academicRepository } from './data-access/academicStore';
import type { SavedTimetable } from './data-access/academicRepository';

export type LoadedTimetable = { status: 'loading' } | { status: 'failed' } | { status: 'loaded'; saved: SavedTimetable | null };

export function useSavedTimetable(): LoadedTimetable {
  const [loaded, setLoaded] = useState<LoadedTimetable>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    const load = () => academicRepository.loadTimetable().then(
      saved => { if (active) setLoaded({ status: 'loaded', saved }); },
      () => { if (active) setLoaded({ status: 'failed' }); },
    );
    void load();
    const unsubscribe = academicRepository.subscribe(load);
    return () => { active = false; unsubscribe(); };
  }, []);
  return loaded;
}
