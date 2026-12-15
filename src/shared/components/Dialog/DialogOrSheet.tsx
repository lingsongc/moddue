// A dialog in the web view or a bottom sheet in the app view, with the same title, content and footer.
import type { ReactNode } from 'react';
import { BottomSheet } from '../BottomSheet/BottomSheet';
import { Dialog } from './Dialog';

export type Presentation = 'dialog' | 'sheet';

type DialogOrSheetProps = {
  presentation: Presentation;
  isOpen: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  headerActions?: ReactNode;
  showCloseButton?: boolean;
  size?: 'small' | 'large';
};

export function DialogOrSheet({ presentation, showCloseButton, size, ...props }: DialogOrSheetProps) {
  return presentation === 'dialog' ? <Dialog {...props} showCloseButton={showCloseButton} size={size} /> : <BottomSheet {...props} />;
}
