// How far a save to or an add from Google Drive has got, with Cancel. It shows in every file list while one runs, and
// isn't announced as it counts; the toast at the end is.
import { useEffectEvent, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { driveJob } from '../transfers/driveCopyStore';
import type { DriveJobProgress } from '../transfers/driveJob';

/** True from the press that starts a copy until its result, when no other can start. */
export function useDriveBusy() {
  return useSyncExternalStore(driveJob.subscribe, driveJob.busy, driveJob.busy);
}

/** returnFocus moves focus elsewhere when the line goes, by Cancel or at the end, while Cancel had it. */
export function DriveCopyStatus({ returnFocus }: { returnFocus(): void }) {
  const progress = useSyncExternalStore(driveJob.subscribe, driveJob.progress, driveJob.progress);
  return progress && <ProgressLine progress={progress} returnFocus={returnFocus} />;
}

function ProgressLine({ progress: { kind, current, total }, returnFocus }: { progress: DriveJobProgress; returnFocus(): void }) {
  const line = useRef<HTMLDivElement>(null);
  const leave = useEffectEvent(returnFocus);
  // A layout effect's cleanup runs while the line is still on the page, so its focus can still be seen.
  useLayoutEffect(() => {
    const element = line.current;
    return () => { if (element?.contains(document.activeElement)) leave(); };
  }, []);
  return <div ref={line}><InlineNotice tone="info" action={<Button variant="text" expandTouchTarget onPress={() => driveJob.cancel()}>Cancel</Button>}>
    {total === 0 ? 'Adding from Google Drive…' : kind === 'save' ? `Saving ${current} of ${total} to Google Drive…` : `Adding ${current} of ${total} from Google Drive…`}
  </InlineNotice></div>;
}
