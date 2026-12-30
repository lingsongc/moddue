// A failed task or event action, with Retry.
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { ViewTaskActions } from '../useTaskActions';

type TaskActionNoticesProps = {
  actions: ViewTaskActions;
  className: string;
  /** Off while details are open, because they show the failure themselves. */
  showFailure: boolean;
};

export function TaskActionNotices({ actions: { busy, failure }, className, showFailure }: TaskActionNoticesProps) {
  if (!failure || !showFailure) return null;
  return <div className={className}><InlineNotice tone="error" announcement="assertive"
    action={<Button variant="text" expandTouchTarget isDisabled={busy} onPress={failure.retry}>Retry</Button>}>Couldn’t save or open this item. Your saved data is kept.</InlineNotice></div>;
}
