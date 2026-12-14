// Brief messages stacked at an edge of the screen, above dialogs, with a Close button and an optional action.
import type { CSSProperties } from 'react';
import { X } from '@keyline-icons/react';
import { UNSTABLE_Toast as AriaToast, UNSTABLE_ToastContent as AriaToastContent, UNSTABLE_ToastRegion as AriaToastRegion } from 'react-aria-components';
import { Button } from '../Button/Button';
import { InlineNotice } from '../InlineNotice/InlineNotice';
import { toastQueues, type ToastContent, type ToastPosition } from './toastQueue';
import styles from './Toast.module.css';

const positions = Object.keys(toastQueues) as ToastPosition[];

export function ToastRegions() {
  return positions.map(position => <AriaToastRegion key={position} queue={toastQueues[position]} aria-label="Notifications"
    className={styles.region} data-position={position}>
    {({ toast }) => <AriaToast toast={toast} aria-label={toast.content.title ?? toast.content.message} className={styles.toast}
      style={{ viewTransitionName: `toast${toast.key}` } as CSSProperties}>
      <ToastMessage content={toast.content} onClose={() => toastQueues[position].close(toast.key)} />
    </AriaToast>}
  </AriaToastRegion>);
}

export function ToastMessage({ content: { message, title, tone = 'info', action }, onClose }: { content: ToastContent; onClose(): void }) {
  return <>
    <AriaToastContent className={styles.content}>
      <InlineNotice title={title} tone={tone} announcement="off" action={action && <Button variant="plain" expandTouchTarget
        onPress={() => { action.onPress(); onClose(); }}>{action.label}</Button>}>{message}</InlineNotice>
    </AriaToastContent>
    <Button className={styles.close} variant="plain" iconOnly expandTouchTarget color="var(--text-secondary)" icon={<X />} aria-label="Close" onPress={onClose} />
  </>;
}
