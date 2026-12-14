// A Handbook's period drawn as a line with its teaching, special weeks and today. Decorative: the dates are in the text below it.
import type { CSSProperties } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import type { CalendarDate } from '@internationalized/date';
import type { HandbookRecord } from '../../academic/domain/academicRecords';
import { formatDay } from '../handbookDisplay';
import { handbookTimeline } from '../handbookTimeline';
import styles from './HandbookTimeline.module.css';

export function HandbookTimeline({ handbook, today }: { handbook: HandbookRecord; today: CalendarDate }) {
  const timeline = handbookTimeline(handbook, today);
  if (!timeline) return null;
  return <span className={styles.timeline}>
    <span className={styles.track} aria-hidden="true">
      {timeline.parts.map((part, index) => <span key={index} className={styles.part} data-kind={part.kind}
        style={{ '--from': part.from, '--to': part.to } as CSSProperties} />)}
      {timeline.today !== null && <span className={styles.today} style={{ '--at': timeline.today } as CSSProperties} />}
    </span>
    <span className={styles.dates}>
      <span>{formatDay(handbook.startDate!)}</span><VisuallyHidden elementType="span"> to </VisuallyHidden><span>{formatDay(handbook.endDate!)}</span>
    </span>
  </span>;
}
