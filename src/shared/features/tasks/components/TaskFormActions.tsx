// Shared task form actions, including an external form target for dialog footers.
import { Button } from '../../../components/Button/Button';
import styles from './TaskFormPresentation.module.css';

type TaskFormActionsProps = { label: string; saving: boolean; formId?: string; onCancel?(): void };

export function TaskFormActions({ label, saving, formId, onCancel }: TaskFormActionsProps) {
  const submit = <Button className={styles.primaryAction} type="submit" form={formId} expandTouchTarget={!onCancel} isPending={saving}>{label}</Button>;
  return onCancel ? <><Button variant="plain" onPress={onCancel}>Cancel</Button>{submit}</>
    : <div className={styles.pageActions}>{submit}</div>;
}
