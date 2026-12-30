// The strokes on a page that aren't an annotation yet: the one being drawn, and those waiting for the pen to rest.
import { Fragment, memo, useEffect, useReducer } from 'react';
import { usePage } from '@embedpdf/react/runtime';
import { strokePath, thinStroke, type Stroke } from '../domain/strokes';
import type { HeldShape } from '../heldShape';
import type { DrawingStyle } from '../strokeGroups';
import { boxAround } from './annotationMapping';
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
  const scale = page.transform.viewScale;
  return groups.map(({ style, strokes, current, held }, index) => {
    const line = held ? held.kind === 'line' ? held.stroke : null : current && thinStroke(current);
    return <Fragment key={index}>
      <svg className={styles.drawing} data-kind={style.kind} aria-hidden="true">
        <g transform={`scale(${scale})`} fill="none" stroke={style.colour} strokeWidth={style.width} strokeLinecap="round" strokeLinejoin="round">
          {strokes.map((stroke, number) => <Line key={number} stroke={stroke} />)}
          {line && <path d={strokePath(line)} />}
        </g>
      </svg>
      {held && held.kind !== 'line' && <Shape shape={held} style={style} scale={scale} />}
    </Fragment>;
  });
}

/** In a place of its own like the library's, so the browser rounds both to the same pixels and nothing shifts when it is saved. */
function Shape({ shape: { kind, box }, style: { colour, width }, scale }: { shape: Exclude<HeldShape, { kind: 'line' }>; style: DrawingStyle; scale: number }) {
  const around = boxAround(box, width);
  return <svg className={styles.heldShape} viewBox={[around.x, around.y, around.width, around.height].join(' ')} aria-hidden="true"
    style={{ left: around.x * scale, top: around.y * scale, width: around.width * scale, height: around.height * scale }}>
    <g fill="none" stroke={colour} strokeWidth={width}>
      {kind === 'rectangle' ? <rect {...box} /> : <ellipse cx={box.x + box.width / 2} cy={box.y + box.height / 2} rx={box.width / 2} ry={box.height / 2} />}
    </g>
  </svg>;
}

const Line = memo(({ stroke }: { stroke: Stroke }) => <path d={strokePath(stroke)} />);
