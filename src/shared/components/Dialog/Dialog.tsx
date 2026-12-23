// Shared modal dialog and confirmation dialog built on React Aria.
import type { ReactNode } from 'react';
import {
  Dialog as AriaDialog,
  Heading,
  Modal,
  ModalOverlay,
} from 'react-aria-components';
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
  contentPadding?: 'default' | 'vertical';
  /** Keeps the dialog open on Escape and backdrop clicks, so only its own actions close it. */
  preventDismissal?: boolean;
};
export function Dialog({ isOpen, onOpenChange, onExited, title, children, footer, headerActions, size = 'small', contentPadding = 'default', preventDismissal = false }: DialogProps) {
  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={onOpenChange} isDismissable={!preventDismissal} isKeyboardDismissDisabled={preventDismissal}
      className={styles.overlay}
      onExit={overlay => {
        // Reopening cancels the animations, which rejects these promises and skips onExited.
        if (onExited) Promise.all(overlay.getAnimations().map(animation => animation.finished)).then(onExited, () => {});
      }}>
      <Modal className={styles.modal} data-size={size}>
        <AriaDialog className={styles.dialog}>
          <header className={styles.header}>
            <Heading slot="title" className={styles.title}>{title}</Heading>
            {headerActions}
          </header>
          <div className={styles.content} data-padding={contentPadding}>{children}</div>
          {footer && <footer className={styles.footer}>{footer}</footer>}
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
  isOpen, onOpenChange, title, children, size, confirmLabel, onConfirm,
  cancelLabel = 'Cancel', isDestructive = false,
}: ConfirmationDialogProps) {
  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={title}
      size={size}
      footer={isDestructive ? <>
        <Button variant="plain" color="var(--error)" onPress={() => { onConfirm(); onOpenChange(false); }}>{confirmLabel}</Button>
        <Button onPress={() => onOpenChange(false)}>{cancelLabel}</Button>
      </> : <>
        <Button variant="plain" onPress={() => onOpenChange(false)}>{cancelLabel}</Button>
        <Button onPress={() => { onConfirm(); onOpenChange(false); }}>{confirmLabel}</Button>
      </>}
    >{children}</Dialog>
  );
}
