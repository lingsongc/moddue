// The strokes on a page that aren't an annotation yet: the one being drawn, and those waiting for the pen to rest.
import { memo, useEffect, useReducer } from 'react';
import { usePage } from '@embedpdf/react/runtime';
import type { Stroke } from '../domain/strokes';
import { useDrawing } from './drawing';
import styles from './PdfPages.module.css';

export function DrawingLayer() {
  const page = usePage();
  const drawing = useDrawing();
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    let frame = 0;
    const stop = drawing.subscribe(() => { frame ||= requestAnimationFrame(() => { frame = 0; redraw(); }); });
    return () => { stop(); cancelAnimationFrame(frame); };
  }, [drawing]);
  const groups = drawing.drawn().filter(group => group.page.objectNumber === page.ref.objectNumber);
  return groups.map(({ style, strokes, current }, index) =>
    <svg key={index} className={styles.drawing} data-kind={style.kind} aria-hidden="true">
      <g transform={`scale(${page.transform.viewScale})`} fill="none" stroke={style.colour} strokeWidth={style.width} strokeLinecap="round" strokeLinejoin="round">
        {strokes.map((stroke, number) => <Line key={number} stroke={stroke} />)}
        {current && <path d={pathOf(current)} />}
      </g>
    </svg>);
}

const Line = memo(({ stroke }: { stroke: Stroke }) => <path d={pathOf(stroke)} />);

/** A single point gets a tiny step, so it shows as a dot. */
const pathOf = (stroke: Stroke) => `M${stroke.map(([x, y]) => `${x} ${y}`).join('L')}${stroke.length === 1 ? 'h.01' : ''}`;
