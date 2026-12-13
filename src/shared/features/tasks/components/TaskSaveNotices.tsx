// Live region announcing task and event saves and recovered saves on the page the form returns to.
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { EntryKind } from '../taskActions';

type TaskSaveNoticesProps = { className?: string; formOpen: boolean; saved: EntryKind | null; recovered: boolean; recoveryFailed: boolean };

export function TaskSaveNotices({ className, formOpen, saved, recovered, recoveryFailed }: TaskSaveNoticesProps) {
  // The live region stays mounted so screen readers announce the confirmation when it appears.
  return <div role="status" aria-live="polite" className={className}>
    {saved && !formOpen && <InlineNotice tone="success">{saved === 'task' ? 'Task' : 'Event'} saved on this device.</InlineNotice>}
    {recovered && !saved && !formOpen && <InlineNotice tone="success">Previous saves were recovered on this device.</InlineNotice>}
    {recoveryFailed && !formOpen && <InlineNotice tone="error">Couldn’t check previous saves on this device. Try reopening the app.</InlineNotice>}
  </div>;
}
