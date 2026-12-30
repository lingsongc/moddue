// Shared bottom sheet built on React Aria's Sheet: a modal that slides up from the bottom, dismissed by the scrim, Escape or a
// downward swipe. The owner can refuse dismissal, for example while there are unsaved changes. The app view uses it where
// the web view uses a dialog.
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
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
  const content = useRef<HTMLDivElement>(null);
  useBlurOnClose(isOpen);
  useRiseWithKeyboard(isOpen, content);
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
          <div ref={content} className={styles.content}>{children}</div>
          {footer && <footer className={styles.footer}>{footer}</footer>}
        </SheetContent>
      </Sheet>
    </SheetOverlay>
  );
}

// The library slides a sheet in by scrolling it. The on-screen keyboard of a field focused in it resizes the page meanwhile, which
// holds the scroll up until the keyboard is there; so the sheet goes to its place at once, and rises from where it was.
const slideTime = 1000;
function useRiseWithKeyboard(isOpen: boolean, content: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!isOpen) return;
    // The library counts a held-up sheet as already in, so what matters is that it has only just opened.
    const openedAt = performance.now();
    const rise = () => {
      const sheet = content.current?.closest<HTMLElement>('[data-sheet-content]');
      const scroller = sheet?.closest('[data-sheet-scroll]');
      if (!sheet || !scroller || performance.now() - openedAt > slideTime || !sheet.contains(document.activeElement)) return;
      window.removeEventListener('resize', rise);
      // Never fully out of view, because the library closes a sheet that is.
      const shown = Math.max(24, window.innerHeight - sheet.getBoundingClientRect().top);
      scroller.scrollTop = scroller.scrollHeight;
      // The library waits for its scroll to end before it counts the sheet as open.
      const settle = () => scroller.dispatchEvent(new Event('scrollend'));
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { settle(); return; }
      const { height } = sheet.getBoundingClientRect();
      sheet.animate([{ transform: `translateY(${Math.max(0, height - shown)}px)` }, { transform: 'none' }], { duration: 250, easing: 'cubic-bezier(.2, 0, 0, 1)' })
        .onfinish = settle;
    };
    window.addEventListener('resize', rise);
    return () => window.removeEventListener('resize', rise);
  }, [isOpen, content]);
}

// A field still focused when the sheet starts closing keeps the on-screen keyboard up on touch devices, and the viewport
// resizing under the exit animation leaves the sheet stuck on screen.
function useBlurOnClose(isOpen: boolean) {
  useLayoutEffect(() => {
    if (isOpen) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.closest('[data-sheet-content]')) focused.blur();
  }, [isOpen]);
}
