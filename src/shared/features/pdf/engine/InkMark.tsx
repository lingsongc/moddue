// How a saved pen or highlighter drawing looks on the page: the same line as while it was drawn. The library would refit it with
// curves of its own, up to 1.4 points away, which changes small handwriting. It still places the drawing and handles its presses.
import { memo, useMemo } from 'react';
import { useAnnotation, type AnnotationRendererProps } from '@embedpdf/react/annotation';
import { strokePath } from '../domain/strokes';
import { noteIn } from './annotationMapping';
import { useDrawing } from './drawing';
import { NoteBadge } from './NotedMark';
import styles from './PdfPages.module.css';

type Ink = Extract<AnnotationRendererProps['annotation'], { subtype: 'ink' }>;

export function InkMark({ annotation, frame, native }: AnnotationRendererProps) {
  const isOwn = useAnnotation().canUpdate(annotation.ref);
  if (useDrawing().isReplaced(annotation.nm)) return null;
  // Ink that came with the PDF may have an appearance its points don't tell, such as pen pressure.
  return <>
    {annotation.subtype === 'ink' && isOwn ? <OwnInk ink={annotation} scale={frame.width / annotation.rect.width} /> : native}
    {noteIn(annotation) !== null && <NoteBadge annotation={annotation} />}
  </>;
}

// Kept as it is until it changes, because a change to one of a page's annotations renders them all, and there can be hundreds.
const OwnInk = memo(function OwnInk({ ink, scale }: { ink: Ink; scale: number }) {
  const { rect: { x, y }, inkList, color, strokeWidth, opacity } = ink;
  const paths = useMemo(() => inkList.filter(points => points.length > 0).map(points => strokePath(points.map(({ x, y }) => [x, y] as const))), [inkList]);
  // Starts at the page's corner like the drawing layer, so the browser rounds both to the same pixels and nothing shifts.
  return <svg className={styles.drawing} data-kind={ink.blendMode === 'multiply' ? 'highlighter' : 'pen'} style={{ opacity, left: -x * scale, top: -y * scale }} aria-hidden="true">
    <g transform={`scale(${scale})`} fill="none" stroke={String(color)} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {paths.map((path, index) => <path key={index} d={path} />)}
    </g>
  </svg>;
});
