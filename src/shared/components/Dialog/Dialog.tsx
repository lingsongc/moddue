// Shared modal dialog and confirmation dialog built on React Aria.
import type { ReactNode } from 'react';
import {
  Dialog as AriaDialog,
  Heading,
  Modal,
  ModalOverlay,
} from 'react-aria-components';
import { X } from '@keyline-icons/react';
import { Button } from '../Button/Button';
import styles from './Dialog.module.css';

type DialogProps = {
  isOpen: boolean;
  onOpenChange(open: boolean): void;
  /** Called once the exit animation has finished. */
  onExited?(): void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  headerActions?: ReactNode;
  size?: 'small' | 'large';
  showCloseButton?: boolean;
};
export function Dialog({ isOpen, onOpenChange, onExited, title, children, footer, headerActions, size = 'small', showCloseButton = true }: DialogProps) {
  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={onOpenChange} isDismissable className={styles.overlay}
      onExit={overlay => {
        // Reopening cancels the animations, which rejects these promises and skips onExited.
        if (onExited) Promise.all(overlay.getAnimations().map(animation => animation.finished)).then(onExited, () => {});
      }}>
      <Modal className={styles.modal} data-size={size}>
        <AriaDialog className={styles.dialog}>
          {({ close }) => <>
            <header className={styles.header}>
              <Heading slot="title" className={styles.title}>{title}</Heading>
              {headerActions}
              {showCloseButton && <Button
                type="button"
                iconOnly
                aria-label="Close dialog"
                expandTouchTarget
                className={styles.close}
                onPress={close}
              ><X size={16} /></Button>}
            </header>
            <div className={styles.content}>{children}</div>
            {footer && <footer className={styles.footer}>{footer}</footer>}
          </>}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}

type ConfirmationDialogProps = Omit<DialogProps, 'footer' | 'onExited'> & {
  confirmLabel: string;
  onConfirm(): void;
  cancelLabel?: string;
  isDestructive?: boolean;
};
export function ConfirmationDialog({
  isOpen, onOpenChange, title, children, size, showCloseButton, confirmLabel, onConfirm,
  cancelLabel = 'Cancel', isDestructive = false,
}: ConfirmationDialogProps) {
  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={title}
      size={size}
      showCloseButton={showCloseButton}
      footer={<>
        <Button variant="tonal" onPress={() => onOpenChange(false)}>{cancelLabel}</Button>
        <Button
          variant={isDestructive ? 'outline' : 'primary'}
          color={isDestructive ? 'var(--error)' : undefined}
          onPress={() => { onConfirm(); onOpenChange(false); }}
        >{confirmLabel}</Button>
      </>}
    >{children}</Dialog>
  );
}
