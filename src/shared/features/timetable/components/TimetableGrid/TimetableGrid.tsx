// Weekly timetable grid: one row per day, in alternating bands with today tinted, and hours across, scrolling sideways,
// with module-coloured class blocks and a current-time line it scrolls to on opening. Clashing classes split the row and show their first line only.
// The first line shows the module label, class type and, unless the class runs every week, its weeks. The bottom line
// shows the location and then the class group, which is cut off first.
// Blocks keep 4px inside the outline and 2px clear of the hour lines, which sit centred on the hour. With onSelectClass,
// each block is a button that opens that class. With shown, only those classes are placed, Saturday and Sunday appear
// only when one of them falls there, and the hours follow hoursFrom (all by default, at least minimumHours). With
// mutedMessage the grid is dimmed under that message; without showToday there is no today tint or time line.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { getLocalTimeZone } from '@internationalized/date';
import { Button, VisuallyHidden } from 'react-aria-components';
import { formatMinutes, moduleLabel, weekdayLabel, weeksLabel, type ModuleDraft, type ClassDraft } from '../../timetableDraft';
import { timetableClock, timetableLayout, type TimetableBlock } from '../../timetableLayout';
import styles from './TimetableGrid.module.css';

type TimetableGridProps = {
  modules: ModuleDraft[]; classes: ClassDraft[]; shown?: ClassDraft[]; hoursFrom?: ClassDraft[]; minimumHours?: number; timezone?: string; mutedMessage?: string;
  showToday?: boolean; onSelectClass?: (classId: string) => void;
};

export function TimetableGrid({ modules, classes, shown, hoursFrom, minimumHours, timezone = getLocalTimeZone(), mutedMessage, showToday = true, onSelectClass }: TimetableGridProps) {
  const { startHour, endHour, days } = timetableLayout(modules, classes, { shown, hoursFrom, minimumHours });
  const { day: clockDay, minutes: nowMinutes } = useTimetableClock(timezone);
  const today = showToday ? clockDay : null;
  const scroller = useRef<HTMLDivElement>(null);
  const showsNow = showToday && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;
  const hours = Array.from({ length: endHour - startHour }, (_, index) => startHour + index);
  const position = (minutes: number) => `calc(${(minutes - startHour * 60) / 60} * var(--hour-width))`;
  // Where a 2px line starts so that it is centred on its time.
  const lineStart = (minutes: number) => `calc(${position(minutes)} - 1px)`;

  useLayoutEffect(() => {
    const element = scroller.current;
    const line = element?.querySelector<HTMLElement>(`.${styles.now}`);
    if (element && line) element.scrollLeft = line.offsetLeft - element.clientWidth / 2;
  }, []);

  return (
    <div className={styles.timetable} data-muted={mutedMessage ? true : undefined}>
      {mutedMessage && <p className={styles.mutedMessage} role="status">{mutedMessage}</p>}
      <div className={styles.dayLetters} aria-hidden="true">
        {days.map(({ day }) => <span key={day} data-today={day === today || undefined}>{weekdayLabel(day).slice(0, 3)}</span>)}
      </div>
      <div ref={scroller} className={styles.scroller} role="region" aria-label="Weekly timetable" tabIndex={0}>
        <div className={styles.grid} style={{ '--hours': hours.length } as CSSProperties}>
          <div className={styles.hours} aria-hidden="true">
            {hours.map(hour => <span key={hour} style={{ insetInlineStart: position(hour * 60) }}>{formatMinutes(hour * 60)}</span>)}
          </div>
          <div className={styles.body}>
            {hours.slice(1).map(hour => <div key={hour} className={styles.hourLine} style={{ insetInlineStart: lineStart(hour * 60) }} aria-hidden="true" />)}
            {days.map(({ day, blocks }) => (
              <section key={day} className={styles.day} aria-label={weekdayLabel(day)} data-today={day === today || undefined}>
                {blocks.length > 0 && <ul className={styles.blocks}>
                  {blocks.map(block => {
                    const { id, start, end } = block.classDraft;
                    const startInset = start === startHour * 60 ? 4 : 3;
                    const endInset = end === endHour * 60 ? 4 : 3;
                    return <ClassBlock key={id} block={block} onSelectClass={onSelectClass} style={{
                      insetInlineStart: `calc(${position(start!)} + ${startInset}px)`,
                      inlineSize: `calc(${(end! - start!) / 60} * var(--hour-width) - ${startInset + endInset}px)`,
                    }} />;
                  })}
                </ul>}
              </section>
            ))}
            {showsNow && <div className={styles.now} style={{ insetInlineStart: lineStart(nowMinutes) }} aria-hidden="true" />}
          </div>
        </div>
      </div>
    </div>
  );
}

type ClassBlockProps = { block: TimetableBlock; style?: CSSProperties; onSelectClass?: (classId: string) => void };

// One class in its module's colour; the grid places it.
export function ClassBlock({ block: { classDraft, module, lane, lanes }, style, onSelectClass }: ClassBlockProps) {
  // Narrow side-by-side blocks keep secondary lines for screen readers only.
  const line = (className: string, children: ReactNode) => lanes > 1
    ? <VisuallyHidden elementType="span">{children}</VisuallyHidden> : <span className={className}>{children}</span>;
  const content = <>
    <span className={styles.heading}>
      <strong>{moduleLabel(module)}</strong>{classDraft.type && ` · ${classDraft.type}`}{weeksLabel(classDraft.weeks) && ` · ${weeksLabel(classDraft.weeks)}`}
    </span>
    {module.code && module.title && line(styles.line, module.title)}
    <VisuallyHidden elementType="span">{formatMinutes(classDraft.start)} to {formatMinutes(classDraft.end)}</VisuallyHidden>
    {(classDraft.location || classDraft.group) && line(`${styles.line} ${styles.where}`, <>
      {classDraft.location && <span className={styles.location}>{classDraft.location}</span>}
      {classDraft.group && <span className={styles.group}>
        {classDraft.location && ' · '}<VisuallyHidden elementType="span">Group </VisuallyHidden>{classDraft.group}
      </span>}
    </>)}
  </>;
  return <li className={styles.block} data-clashing={lanes > 1 || undefined} style={{
    ...style, '--lane': lane, '--lanes': lanes,
    '--module-colour': module.colour ? `var(--module-${module.colour})` : undefined,
  } as CSSProperties}>
    {onSelectClass
      ? <Button className={styles.content} onPress={() => onSelectClass(classDraft.id)}>{content}</Button>
      : <div className={styles.content}>{content}</div>}
  </li>;
}

function useTimetableClock(timezone: string): { day: string; minutes: number } {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return timetableClock(timezone, now);
}
