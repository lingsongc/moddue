// The title of the timetable upload page: Update once the open Handbook has a saved module, Set up before.
import { academicRepository } from '../academic/data-access/academicStore';
import { useLocalQuery } from '../../data/localQueries';

export function useTimetableUploadTitle(): string {
  const { query } = useLocalQuery(['timetable-setup'], academicRepository.timetableSetup);
  return query.status === 'loaded' && query.value === 'complete' ? 'Update timetable' : 'Set up timetable';
}
