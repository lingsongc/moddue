// Weekly timetable grid: one row per day, in alternating bands with today tinted, and hours across, scrolling sideways,
// with module-coloured class blocks and a current-time line it scrolls to on opening. Clashing classes split the row and show their first line only.
// The bottom line shows the location and then the class group, which is cut off first.
// Blocks keep 4px inside the outline and 2px clear of the hour lines, which sit centred on the hour. With onSelectClass,
// each block is a button that opens that class.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Button } from 'react-aria-components';
import { formatMinutes, moduleLabel, weekdayLabel, weekdays, type ModuleDraft, type SessionDraft } from '../../timetableDraft';
import { timetableLayout } from '../../timetableLayout';
import styles from './TimetableGrid.module.css';

type TimetableGridProps = { modules: ModuleDraft[]; sessions: SessionDraft[]; onSelectClass?: (sessionId: string) => void };

export function TimetableGrid({ modules, sessions, onSelectClass }: TimetableGridProps) {
  const { startHour, endHour, days } = timetableLayout(modules, sessions);
  const nowMinutes = useMinuteOfDay();
  const today = weekdays[(new Date().getDay() + 6) % 7];
  const scroller = useRef<HTMLDivElement>(null);
  const showsNow = nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;
  const hours = Array.from({ length: endHour - startHour }, (_, index) => startHour + index);
  const position = (minutes: number) => `calc(${(minutes - startHour * 60) / 60} * var(--hour-width))`;

  useLayoutEffect(() => {
    const element = scroller.current;
    const line = element?.querySelector<HTMLElement>(`.${styles.now}`);
    if (element && line) element.scrollLeft = line.offsetLeft - element.clientWidth / 2;
  }, []);

  return (
    <div className={styles.timetable}>
      <div className={styles.dayLetters} aria-hidden="true">
        {days.map(({ day }) => <span key={day} data-today={day === today || undefined}>{weekdayLabel(day).slice(0, 3)}</span>)}
      </div>
      <div ref={scroller} className={styles.scroller} role="region" aria-label="Weekly timetable" tabIndex={0}>
        <div className={styles.grid} style={{ '--hours': hours.length } as CSSProperties}>
          <div className={styles.hours} aria-hidden="true">
            {hours.map(hour => <span key={hour} style={{ insetInlineStart: position(hour * 60) }}>{formatMinutes(hour * 60)}</span>)}
          </div>
          <div className={styles.body}>
            {hours.slice(1).map(hour => <div key={hour} className={styles.hourLine} style={{ insetInlineStart: position(hour * 60) }} aria-hidden="true" />)}
            {days.map(({ day, blocks }) => (
              <section key={day} className={styles.day} aria-label={weekdayLabel(day)} data-today={day === today || undefined}>
                {blocks.length > 0 && <ul className={styles.blocks}>
                  {blocks.map(({ session, module, lane, lanes }) => {
                    const shown = (className: string) => lanes > 1 ? styles.visuallyHidden : className;
                    const startInset = session.start === startHour * 60 ? 4 : 3;
                    const endInset = session.end === endHour * 60 ? 4 : 3;
                    const content = <>
                      <span className={styles.heading}>
                        <strong>{moduleLabel(module)}</strong>{session.type && ` · ${session.type}`}
                      </span>
                      {module.code && module.title && <span className={shown(styles.line)}>{module.title}</span>}
                      <span className={styles.visuallyHidden}>{formatMinutes(session.start)} to {formatMinutes(session.end)}</span>
                      {(session.location || session.group) && <span className={shown(`${styles.line} ${styles.where}`)}>
                        {session.location && <span className={styles.location}>{session.location}</span>}
                        {session.group && <span className={styles.group}>
                          {session.location && ' · '}<span className={styles.visuallyHidden}>Group </span>{session.group}
                        </span>}
                      </span>}
                    </>;
                    return <li key={session.id} className={styles.block} style={{
                      insetInlineStart: `calc(${position(session.start!)} + ${startInset}px)`,
                      inlineSize: `calc(${(session.end! - session.start!) / 60} * var(--hour-width) - ${startInset + endInset}px)`,
                      '--lane': lane, '--lanes': lanes,
                      '--module-colour': module.colour ? `var(--module-${module.colour})` : undefined,
                    } as CSSProperties}>
                      {onSelectClass
                        ? <Button className={styles.content} onPress={() => onSelectClass(session.id)}>{content}</Button>
                        : <div className={styles.content}>{content}</div>}
                    </li>;
                  })}
                </ul>}
              </section>
            ))}
            {showsNow && <div className={styles.now} style={{ insetInlineStart: position(nowMinutes) }} aria-hidden="true" />}
          </div>
        </div>
      </div>
    </div>
  );
}

function useMinuteOfDay(): number {
  const read = () => { const now = new Date(); return now.getHours() * 60 + now.getMinutes(); };
  const [minutes, setMinutes] = useState(read);
  useEffect(() => {
    const timer = setInterval(() => setMinutes(read()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return minutes;
}
