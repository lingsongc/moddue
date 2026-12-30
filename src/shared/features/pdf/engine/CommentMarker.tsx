// How a comment looks on the page: a square bubble in the comment's colour, with lines cut out of it. The library still places it and handles its
// presses. The same bubble follows a mouse or pen while the Comment tool is chosen, where a press will put it.
import { useEffect, useState, type RefObject } from 'react';
import { useAnnotationState, type AnnotationRendererProps } from '@embedpdf/react/annotation';
import { useToolCursor } from '@embedpdf/react/interaction';
import { useStageState } from '@embedpdf/react/stage';
import { watchPenHover } from '../../../shell/penHover';
import styles from './PdfPages.module.css';

/** Keyline's message-square-lines as one filled shape, its lines being holes. The ring follows the middle of the icon's own outline. */
const viewBox = '2 2 20 20';
const ring = 'M6 3L18 3C19.6569 3 21 4.3431 21 6L21 14C21 15.6569 19.6569 17 18 17L7 17L3 21L3 6C3 4.3431 4.3431 3 6 3Z';
const bubble = 'M6 2H18A4 4 0 0 1 22 6V14A4 4 0 0 1 18 18H7.414L3.707 21.707A1 1 0 0 1 2 21V6A4 4 0 0 1 6 2Z'
  + 'M8 7H16A1 1 0 0 1 16 9H8A1 1 0 0 1 8 7ZM8 11H13A1 1 0 0 1 13 13H8A1 1 0 0 1 8 11Z';
/** A comment's size on screen from 100% zoom up; below that it shrinks with the page. */
const fullSize = 80 / 3;

export function CommentMarker({ annotation, selected }: AnnotationRendererProps) {
  const isAlone = useAnnotationState().selected.length === 1;
  return <svg className={styles.comment} viewBox={viewBox} data-alone={(selected && isAlone) || undefined} aria-hidden="true">
    {selected && <path className={styles.commentRing} d={ring} />}
    <path d={bubble} fillRule="evenodd" fill={'color' in annotation ? String(annotation.color) : undefined} />
  </svg>;
}

/** A mouse gets the bubble as its cursor. Android shows no such cursor for a pen, so for a pen it is drawn on the page. */
export function CommentPointer({ colour, region }: { colour: string; region: RefObject<HTMLDivElement | null> }) {
  const size = Math.round(fullSize * Math.min(1, useStageState(({ zoomLevel }) => zoomLevel)));
  const [pen, setPen] = useState<{ x: number; y: number } | null>(null);
  useToolCursor({ toolId: 'note', cursors: { crosshair: { hotspot: { x: size / 2, y: size / 2 },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${viewBox}" opacity=".7"><path d="${bubble}" fill-rule="evenodd" fill="${colour}"/></svg>` } } });
  useEffect(() => {
    const element = region.current;
    if (!element) return;
    return watchPenHover(element, {
      onMove({ target, clientX, clientY }) {
        // The library sets the cursor above only where a press would place a comment.
        const isPlace = getComputedStyle(target as Element).cursor.startsWith('url(');
        const corner = element.getBoundingClientRect();
        setPen(isPlace ? { x: clientX - corner.x, y: clientY - corner.y } : null);
      },
      onGone({ target, pointerId, clientX, clientY }) {
        setPen(null);
        // The library waits for the pen to leave too, or its own previews would stay on the page.
        for (let left = target as Element | null; left && left !== element; left = left.parentElement) {
          left.dispatchEvent(new PointerEvent('pointerleave', { pointerId, pointerType: 'pen', clientX, clientY }));
        }
      },
    });
  }, [region]);
  return pen && <svg className={styles.commentPreview} viewBox={viewBox} aria-hidden="true"
    style={{ inlineSize: size, blockSize: size, translate: `${pen.x - size / 2}px ${pen.y - size / 2}px` }}>
    <path d={bubble} fillRule="evenodd" fill={colour} />
  </svg>;
}
