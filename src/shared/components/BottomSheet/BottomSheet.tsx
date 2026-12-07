// Shared bottom sheet built on React Aria: a modal that slides up from the bottom, dismissed by the scrim, Escape or a
// downward swipe from its handle and header. The app view uses it where the web view uses a dialog.
import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import styles from './BottomSheet.module.css';

type BottomSheetProps = {
  isOpen: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
};

// How far the header must be dragged down before releasing it closes the sheet.
const dismissDistance = 80;

export function BottomSheet({ isOpen, onOpenChange, title, children, footer }: BottomSheetProps) {
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);

  const beginDrag = (event: PointerEvent) => {
    start.current = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDrag = (event: PointerEvent) => {
    if (start.current !== null) setDrag(Math.max(0, event.clientY - start.current));
  };
  const endDrag = (commit: boolean) => {
    if (start.current === null) return;
    start.current = null;
    setDrag(0);
    if (commit && drag >= dismissDistance) onOpenChange(false);
  };

  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={onOpenChange} isDismissable className={styles.overlay}>
      <Modal className={styles.modal} style={{ '--drag': `${drag}px` } as CSSProperties} data-dragging={drag > 0 || undefined}>
        <AriaDialog className={styles.sheet}>
          <header className={styles.header} onPointerDown={beginDrag} onPointerMove={moveDrag}
            onPointerUp={() => endDrag(true)} onPointerCancel={() => endDrag(false)}>
            <span className={styles.handle} aria-hidden="true" />
            <Heading slot="title" className={styles.title}>{title}</Heading>
          </header>
          <div className={styles.content}>{children}</div>
          {footer && <footer className={styles.footer}>{footer}</footer>}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
