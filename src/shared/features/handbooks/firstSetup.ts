// First setup: whether Handbook setup must open on its own because this device has no Handbook, and the hook the shells
// use to hold that answer until the user finishes setup.
import { useEffect, useState } from 'react';
import { academicRepository } from '../academic/data-access/academicStore';

export type FirstSetupState = 'checking' | 'needed' | 'not-needed';

// A device that cannot read its Handbooks shows the app, where the pages report the storage problem.
export async function checkFirstSetup(countHandbooks: () => Promise<number>): Promise<Exclude<FirstSetupState, 'checking'>> {
  try {
    return await countHandbooks() === 0 ? 'needed' : 'not-needed';
  } catch {
    return 'not-needed';
  }
}

// Checked once per page load. Saving the Handbook does not end first setup; finishing the timetable step does.
export function useFirstSetup(): [FirstSetupState, () => void] {
  const [state, setState] = useState<FirstSetupState>('checking');
  useEffect(() => {
    let active = true;
    void checkFirstSetup(() => academicRepository.countHandbooks()).then(result => { if (active) setState(result); });
    return () => { active = false; };
  }, []);
  return [state, () => setState('not-needed')];
}
