// What happened to the last action: a failure with Retry, and a deleted task or event with Restore.
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { ViewTaskActions } from '../useTaskActions';

type TaskActionNoticesProps = {
  actions: ViewTaskActions;
  className: string;
  /** Off while details are open, because they show the failure themselves. */
  showFailure: boolean;
};

export function TaskActionNotices({ actions, className, showFailure }: TaskActionNoticesProps) {
  const { busy, failure, deleted } = actions;
  return <>
    {failure && showFailure && <div className={className}><InlineNotice tone="error" announcement="assertive"
      action={<Button variant="plain" isDisabled={busy} onPress={failure.retry}>Retry</Button>}>Couldn’t save or open this item. Your saved data is kept.</InlineNotice></div>}
    {deleted && <div className={className}><InlineNotice tone="info" announcement="polite"
      action={<Button variant="plain" isDisabled={busy} onPress={() => { void actions.restoreDeleted(); }}>Restore</Button>}>{deleted.kind === 'task' ? 'Task' : 'Event'} moved to bin.</InlineNotice></div>}
  </>;
}
