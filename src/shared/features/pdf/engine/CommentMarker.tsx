// How a comment looks on the page: a round bubble in the comment's colour. The library still places it and handles its presses.
import { useAnnotationState, type AnnotationRenderer, type AnnotationRendererProps } from '@embedpdf/react/annotation';
import styles from './PdfPages.module.css';

function CommentMarker({ annotation, selected }: AnnotationRendererProps) {
  const isAlone = useAnnotationState().selected.length === 1;
  return <div className={styles.comment} data-selected={selected || undefined} data-alone={(selected && isAlone) || undefined}
    style={{ color: 'color' in annotation ? String(annotation.color) : undefined }}>
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <path d="M14 2A12 12 0 1 1 14 26H4A2 2 0 0 1 2 24V14A12 12 0 0 1 14 2Z" fill="currentColor" />
      <path d="M9 12H19M9 17H15" />
    </svg>
  </div>;
}

export const annotationRenderers: AnnotationRenderer[] = [{ id: 'comment', for: ({ subtype }) => subtype === 'text', component: CommentMarker }];
