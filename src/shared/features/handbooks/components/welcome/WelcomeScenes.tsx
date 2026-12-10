// The welcome page's illustrated stage: one scene per step, each over its own background, with the current scene
// shown and its entrance played. Decorative only, so it is hidden from assistive technology.
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { Check, RefreshCw } from '@keyline-icons/react';
import { SyncRings, TagMarquee, TaskWall, TermTimeline, WeekWall } from './WelcomeBackgrounds';
import styles from './WelcomeScenes.module.css';

type WelcomeScenesProps = { step: number; onSwipe: (direction: 1 | -1) => void };

const tasks = [
  { title: 'Problem set 3', meta: 'CS2040S · Assignment', due: 'Today, 23:59', tone: 'warning', colour: 'sky' },
  { title: 'Lab report draft', meta: 'BS1006 · Report', due: 'Fri, 12:00', tone: 'info', colour: 'rose' },
  { title: 'Midterm revision', meta: 'MA1521 · Exam', due: 'Done', tone: 'success', colour: 'violet' },
];
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const classes = [
  { day: 1, hour: 1, length: 2, colour: 'sky', code: 'CS2040S' }, { day: 3, hour: 1, length: 1, colour: 'violet', code: 'MA1521' },
  { day: 2, hour: 2, length: 2, colour: 'teal', code: 'CS2030S' }, { day: 4, hour: 3, length: 2, colour: 'rose', code: 'BS1006' },
  { day: 1, hour: 4, length: 1, colour: 'ochre', code: 'GEA1000' }, { day: 5, hour: 2, length: 1, colour: 'sky', code: 'CS2040S' },
  { day: 3, hour: 4, length: 2, colour: 'green', code: 'ST2334' }, { day: 5, hour: 5, length: 2, colour: 'violet', code: 'MA1521' },
];
const hours = 6;
const handbookDates = [
  ['Handbook', '3 Aug 2026 - 10 Jan 2027'], ['Teaching', '10 Aug - 13 Nov 2026'], ['Recess', '19 - 27 Sep 2026'],
  ['Reading', '14 - 20 Nov 2026'], ['Exams', '21 Nov - 5 Dec 2026'],
];
const handbookModules = [['CS2040S', 'sky'], ['MA1521', 'violet'], ['CS2030S', 'teal'], ['BS1006', 'rose']];
const swipeDistance = 40;

export function WelcomeScenes({ step, onSwipe }: WelcomeScenesProps) {
  const touchStart = useRef<number | null>(null);
  return <div className={styles.stage} aria-hidden="true"
    onTouchStart={event => { touchStart.current = event.touches[0].clientX; }}
    onTouchEnd={event => {
      if (touchStart.current === null) return;
      const distance = event.changedTouches[0].clientX - touchStart.current;
      if (Math.abs(distance) > swipeDistance) onSwipe(distance < 0 ? 1 : -1);
      touchStart.current = null;
    }}>
    <Scene active={step === 0} background={<TagMarquee />} className={styles.heroScene}>
      <div className={styles.hero}><img className={styles.logo} src="/moddue-logo.svg" alt="" /></div>
    </Scene>
    <Scene active={step === 1} background={<TaskWall />}>
      <div className={styles.tasks}>
        {tasks.map(task => <div key={task.title} className={styles.task} style={colour(task.colour)}>
          <span className={styles.taskBody}><span className={styles.taskTitle}>{task.title}</span>
            <span className={styles.taskMeta}>{task.meta}<span className={styles.badge} data-tone={task.tone}>{task.due}</span></span></span>
        </div>)}
        <span className={styles.check}><Check size={28} /></span>
      </div>
    </Scene>
    <Scene active={step === 2} background={<WeekWall />}>
      <div className={styles.week}>
        {days.map(day => <span key={day} className={styles.day}>{day}</span>)}
        {freeSlots().map(([day, hour]) => <span key={`${day}-${hour}`} className={styles.slot} style={{ gridColumn: day, gridRow: hour + 1 }} />)}
        {classes.map((block, i) => <span key={i} className={styles.block}
          style={{ gridColumn: block.day, gridRow: `${block.hour + 1} / span ${block.length}`, ...colour(block.colour), '--i': i } as CSSProperties}>{block.code}</span>)}
      </div>
    </Scene>
    <Scene active={step === 3} background={<SyncRings />}>
      <div className={styles.devices}>
        <div className={styles.orbit}>
          <Device kind="tablet" bars={[['violet', 80], ['sky', 100], ['green', 60]]} />
          <Device kind="laptop" bars={[['sky', 70], ['teal', 50], ['rose', 85], ['ochre', 40]]} />
          <Device kind="phone" bars={[['sky', 100], ['teal', 70], ['rose', 85]]} />
        </div>
        <span className={styles.sync}><RefreshCw size={30} /></span>
      </div>
    </Scene>
    <Scene active={step === 4} background={<TermTimeline />}>
      <div className={styles.handbook}>
        <div className={styles.handbookCard} data-behind="">
          <span className={styles.handbookName}>AY2025/26 · Semester 2</span>
          <span className={styles.handbookMeta}>NUS · Year 1</span><span className={styles.handbookMeta}>12 Jan 2026 - 9 May 2026</span>
        </div>
        <div className={styles.handbookCard}>
          <span className={styles.handbookTop}><span className={styles.handbookName}>AY2026/27 · Semester 1</span><span className={styles.badge} data-tone="success">Current</span></span>
          <span className={styles.handbookMeta}>NUS · Semester 1 · Year 2</span>
          <dl className={styles.handbookDates}>{handbookDates.map(([label, dates]) => <div key={label}><dt>{label}</dt><dd>{dates}</dd></div>)}</dl>
          <span className={styles.handbookHeading}>{handbookModules.length} modules</span>
          <span className={styles.handbookModules}>
            {handbookModules.map(([code, moduleColour], i) => <span key={code} style={{ ...colour(moduleColour), '--i': i } as CSSProperties}>{code}</span>)}
          </span>
        </div>
      </div>
    </Scene>
  </div>;
}

function Scene({ active, background, className = '', children }: { active: boolean; background: ReactNode; className?: string; children: ReactNode }) {
  return <div className={`${styles.scene} ${className}`} data-active={active || undefined}>
    <div className={styles.background}>{background}</div>
    {children}
  </div>;
}

function Device({ kind, bars }: { kind: 'laptop' | 'tablet' | 'phone'; bars: [string, number][] }) {
  return <div className={styles.device} data-kind={kind}>
    <span className={styles.screen}>{bars.map(([barColour, width], i) => <span key={i} style={{ ...colour(barColour), inlineSize: `${width}%` }} />)}</span>
  </div>;
}

const colour = (name: string) => ({ '--c': `var(--module-${name})` }) as CSSProperties;

function freeSlots() {
  const taken = new Set(classes.flatMap(({ day, hour, length }) => Array.from({ length }, (_, i) => `${day}-${hour + i}`)));
  return days.flatMap((_, d) => Array.from({ length: hours }, (_, h) => [d + 1, h + 1] as const)).filter(([day, hour]) => !taken.has(`${day}-${hour}`));
}
