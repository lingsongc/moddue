// The persistent warning at the top of the app while the open Handbook's timetable setup is incomplete, offering Set up.
// It follows academic record changes, so saving the first module clears it and removing every module brings it back.
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { academicRepository } from '../../academic/data-access/academicStore';
import { useAcademicQuery } from '../../academic/useAcademicQuery';

export function TimetableSetupWarning({ className, onCompleteSetup }: { className?: string; onCompleteSetup: () => void }) {
  const setup = useAcademicQuery(academicRepository.timetableSetup);
  if (setup.status !== 'loaded' || setup.value !== 'incomplete') return null;
  return <div className={className}>
    <InlineNotice tone="warning" actionPlacement="end" action={<Button variant="plain" aria-label="Set up timetable" onPress={onCompleteSetup}>Set up</Button>}>
      Timetable not set up.
    </InlineNotice>
  </div>;
}
