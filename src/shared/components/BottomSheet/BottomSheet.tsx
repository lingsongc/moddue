// Shared bottom sheet built on React Aria's Sheet: a modal that slides up from the bottom, dismissed by the scrim, Escape or a
// downward swipe. The owner can refuse dismissal, for example while there are unsaved changes. The app view uses it where
// the web view uses a dialog.
import type { ReactNode } from 'react';
import { Heading, Sheet, SheetBackdrop, SheetContent, SheetOverlay } from 'react-aria-components';
import styles from './BottomSheet.module.css';

type BottomSheetProps = {
  isOpen: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  headerActions?: ReactNode;
  preventDismissal?: boolean;
};

export function BottomSheet({ isOpen, onOpenChange, title, children, footer, headerActions, preventDismissal = false }: BottomSheetProps) {
  return (
    <SheetOverlay isOpen={isOpen} onOpenChange={onOpenChange} preventDismissal={preventDismissal} className={styles.overlay}>
      <SheetBackdrop className={styles.backdrop} swipeAnimation={styles.fade} />
      <Sheet className={styles.modal}>
        <SheetContent className={styles.sheet}>
          <header className={styles.header}>
            <span className={styles.handle} aria-hidden="true" />
            <div className={styles.titleRow}>
              <Heading slot="title" className={styles.title}>{title}</Heading>
              {headerActions}
            </div>
          </header>
          <div className={styles.content}>{children}</div>
          {footer && <footer className={styles.footer}>{footer}</footer>}
        </SheetContent>
      </Sheet>
    </SheetOverlay>
  );
}
