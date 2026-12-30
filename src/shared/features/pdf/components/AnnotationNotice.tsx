// Says when the open PDF was deleted, or when its annotations couldn't be saved or loaded, with the way to put it right.
import { useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { AnnotationSessionState } from '../annotationSession';
import styles from './PdfViewer.module.css';

type AnnotationNoticeProps = { state: AnnotationSessionState; onRetry(): void; onRestore(): Promise<void> };

export function AnnotationNotice({ state: { problem, isPdfDeleted }, onRetry, onRestore }: AnnotationNoticeProps) {
  const [restoreFailed, setRestoreFailed] = useState(false);
  if (!isPdfDeleted && !problem) return null;
  const restore = () => {
    setRestoreFailed(false);
    onRestore().catch(() => setRestoreFailed(true));
  };
  return <div className={styles.problem}>{isPdfDeleted
    ? <InlineNotice tone="error" announcement="assertive" action={<Button variant="text" expandTouchTarget onPress={restore}>Restore</Button>}>
      {restoreFailed ? 'Couldn’t restore this PDF. Try again.' : 'This PDF was deleted. Restore it to keep annotating.'}</InlineNotice>
    : <InlineNotice tone="error" announcement="assertive" action={<Button variant="text" expandTouchTarget onPress={onRetry}>Try again</Button>}>
      {problem === 'save' ? 'Couldn’t save this annotation.' : 'Couldn’t load the latest annotations.'}</InlineNotice>}</div>;
}
