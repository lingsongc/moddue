// First setup: whether Handbook setup must open on its own because this device has no Handbook, and the hook the shells
// use to step from the welcome page to Handbook setup and on, once the timetable step is left, into the app. A device
// with Handbooks but none open opens the latest first.
import { useEffect, useState } from 'react';
import { go, pathFor } from '../../shell/navigation';
import { academicRepository } from '../academic/data-access/academicStore';

export type FirstSetupState = 'checking' | 'needed' | 'not-needed';
export type FirstSetupStage = 'checking' | 'welcome' | 'setup' | 'done';

// A device that cannot read its Handbooks shows the app, where the pages report the storage problem.
export async function checkFirstSetup(openLatestHandbook: () => Promise<boolean>): Promise<Exclude<FirstSetupState, 'checking'>> {
  try {
    return await openLatestHandbook() ? 'not-needed' : 'needed';
  } catch {
    return 'not-needed';
  }
}

// Checked once per page load. Saving the Handbook does not end first setup; leaving the timetable step does, for a New
// Handbook too.
export function useFirstSetup() {
  const [state, setState] = useState<FirstSetupState>('checking');
  const [welcomed, setWelcomed] = useState(false);
  useEffect(() => {
    let active = true;
    void checkFirstSetup(() => academicRepository.openLatestHandbook()).then(result => { if (active) setState(result); });
    return () => { active = false; };
  }, []);
  const finish = (path: string) => { setState('not-needed'); go(path, true); };
  const stage: FirstSetupStage = state === 'checking' ? 'checking' : state === 'not-needed' ? 'done' : welcomed ? 'setup' : 'welcome';
  return {
    stage,
    welcome: { onGetStarted: () => setWelcomed(true), onRestored: () => finish('/') },
    setupExits: {
      onEnterTimetableManually: () => finish(pathFor('manual-timetable')),
      onUploadTimetable: () => finish(pathFor('upload-timetable')),
      onSkipTimetable: () => finish('/'),
    },
  };
}
