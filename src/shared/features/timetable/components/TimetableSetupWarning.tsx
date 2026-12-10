// The persistent warning at the top of the app while the open Handbook's timetable setup is incomplete, offering Set up.
// It follows academic record changes, so saving the first module clears it and removing every module brings it back.
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { academicRepository } from '../../academic/data-access/academicStore';
import type { TimetableSetup } from '../../academic/data-access/academicRepository';

export function TimetableSetupWarning({ className, onCompleteSetup }: { className?: string; onCompleteSetup: () => void }) {
  const [setup, setSetup] = useState<TimetableSetup | null>(null);
  useEffect(() => {
    let active = true;
    const load = () => academicRepository.timetableSetup().then(result => { if (active) setSetup(result); }, () => undefined);
    void load();
    const unsubscribe = academicRepository.subscribe(load);
    return () => { active = false; unsubscribe(); };
  }, []);

  if (setup !== 'incomplete') return null;
  return <div className={className}>
    <InlineNotice tone="warning" actionPlacement="end" action={<Button variant="text" aria-label="Set up timetable" onPress={onCompleteSetup}>Set up</Button>}>
      Timetable not set up.
    </InlineNotice>
  </div>;
}
