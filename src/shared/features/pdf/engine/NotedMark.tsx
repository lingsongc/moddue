// A small round badge at the corner of a mark that has a note, to show there is something to read.
import type { AnnotationRendererProps } from '@embedpdf/react/annotation';
import { refKey } from './annotationMapping';
import styles from './PdfPages.module.css';

export function NotedMark({ native, annotation }: AnnotationRendererProps) {
  return <>{native}<NoteBadge annotation={annotation} /></>;
}

/** useCommentPresses opens the note when this is pressed. */
export const NoteBadge = ({ annotation }: Pick<AnnotationRendererProps, 'annotation'>) =>
  <span className={styles.noteBadge} data-note-of={refKey(annotation.ref)} aria-hidden="true" />;
