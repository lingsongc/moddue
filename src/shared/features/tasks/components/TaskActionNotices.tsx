// What happened to the last task action: a failure with Retry, and a deleted task with Restore.
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { ViewTaskActions } from '../useTaskActions';

type TaskActionNoticesProps = {
  actions: ViewTaskActions;
  className: string;
  /** Off while task details are open, because they show the failure themselves. */
  showFailure: boolean;
};

export function TaskActionNotices({ actions, className, showFailure }: TaskActionNoticesProps) {
  const { busy, failure, deletedId } = actions;
  return <>
    {failure && showFailure && <div className={className}><InlineNotice tone="error" announcement="assertive"
      action={<Button variant="plain" isDisabled={busy} onPress={failure.retry}>Retry</Button>}>Couldn’t save or open this task. Your saved data is kept.</InlineNotice></div>}
    {deletedId && <div className={className}><InlineNotice tone="info" announcement="polite"
      action={<Button variant="plain" isDisabled={busy} onPress={() => { void actions.restoreDeleted(); }}>Restore</Button>}>Task moved to bin.</InlineNotice></div>}
  </>;
}
