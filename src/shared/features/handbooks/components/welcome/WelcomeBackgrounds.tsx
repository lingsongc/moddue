// Welcome page backgrounds, one per step: an uncoloured echo of the step's content with a few faint splashes of
// module colour. Tags for the welcome, empty task cards, an empty week, Wi-Fi rings and a term timeline.
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import styles from './WelcomeBackgrounds.module.css';

const tagRows = [
  ['CS2040S', 'MA1521', 'GEA1000', 'BS1006', 'CS2030S', 'ST2334', 'IS1108', 'EC1101E'],
  ['E Math', 'A Math', 'Physics', 'Chemistry', 'Biology', 'Combined Science', 'Geography'],
  ['NUS', 'NTU', 'SMU', 'SUTD', 'SIT', 'SUSS', 'Singapore Poly', 'Ngee Ann Poly'],
  ['English', 'Mother Tongue', 'History', 'Literature', 'POA', 'Computing', 'Art', 'Music'],
  ['Temasek Poly', 'Nanyang Poly', 'Republic Poly', 'Junior College', 'Secondary 3', 'Year 2'],
  ['H2 Math', 'H2 Physics', 'H1 General Paper', 'H2 Economics', 'H2 Chemistry', 'H1 Project Work'],
  ['MA2001', 'LAJ1201', 'CS1231S', 'HSI1000', 'DTK1234', 'GESS1025', 'PC1101', 'CM1102'],
  ['Design & Technology', 'Food & Nutrition', 'Social Studies', 'Tamil', 'Malay', 'Chinese'],
  ['Semester 1', 'Recess Week', 'Reading Week', 'Finals', 'Term 3', 'Prelims', 'O-Levels'],
];
const moduleColours = ['sky', 'teal', 'green', 'olive', 'ochre', 'rust', 'rose', 'berry', 'violet', 'slate'];
const ringGap = 34;
const firstRing = 64;
const ringReach = 2000;

export function TagMarquee() {
  const marquee = useRef<HTMLDivElement>(null);
  const [repetitions, setRepetitions] = useState<Record<number, number>>({});
  const moving = [...tagRows, ...tagRows.map(row => [...row.slice(3), ...row.slice(0, 3)])];
  useEffect(() => {
    const element = marquee.current;
    if (!element) return;
    const runs = [...element.querySelectorAll<HTMLDivElement>(`.${styles.tagRun}`)].filter(run => run === run.parentElement?.firstElementChild);
    const resize = new ResizeObserver(() => setRepetitions(current => {
      const next = { ...current };
      let changed = false;
      runs.forEach((run, index) => {
        const count = current[index] ?? 2;
        const sequenceWidth = run.offsetWidth / count;
        if (!sequenceWidth) return;
        const needed = Math.max(2, Math.ceil((element.clientWidth + 12) / sequenceWidth));
        if (needed !== count) { next[index] = needed; changed = true; }
      });
      return changed ? next : current;
    }));
    resize.observe(element);
    runs.forEach(run => resize.observe(run));
    return () => resize.disconnect();
  }, []);
  return <div ref={marquee} className={styles.marquee}>
    {tagRows.slice(0, 6).reverse().map((row, r) => <StillTrack key={`above-${r}`} labels={row} row={5 - r} repetitions={repetitions[r] ?? 2} />)}
    {moving.map((row, r) => <div key={`moving-${r}`} className={styles.track} style={{ animationDuration: `${50 + (r % 3) * 15}s` }}>
      {[0, 1].map(copy => <div key={copy} className={styles.tagRun}>
        {repeat(row, repetitions[r + 6] ?? 2).map((label, i) => <span key={i} className={styles.tag} data-outline={(i + r) % 4 === 3 || undefined}
          style={{ '--c': colourAt(i * 3 + r) } as Style}>{label}</span>)}
      </div>)}
    </div>)}
    {tagRows.slice(3).map((row, r) => <StillTrack key={`below-${r}`} labels={row} row={r + 1} repetitions={repetitions[r + 24] ?? 2} />)}
  </div>;
}

// Still rows above and below the moving band fill the rest of the stage. Their labels only set each tag's width.
function StillTrack({ labels, row, repetitions }: { labels: string[]; row: number; repetitions: number }) {
  return <div className={styles.stillTrack} style={{ translate: `${-(row % 4) * 60}px 0` }}>
    <div className={styles.tagRun}>{repeat(labels, repetitions).map((label, i) => <span key={i} className={styles.stillTag} data-splotch={scattered(row * 13 + i, 16) || undefined}
      style={{ '--c': colourAt(i * 5 + row) } as Style}>{label}</span>)}
    </div>
  </div>;
}

export function TaskWall() {
  return <div className={styles.taskWall}>
    {Array.from({ length: 72 }, (_, i) => {
      const kind = scattered(i, 30) ? (scattered(i + 5, 50) ? 'splotch' : 'gap') : undefined;
      return <div key={i} className={styles.ghostTask} data-kind={kind} data-shifted={i % 2 === 1 || undefined}
        style={{ '--c': colourAt(i * 3) } as Style}>
        <span className={styles.ghostLines}><span /><span /></span>
      </div>;
    })}
  </div>;
}

// Each day column runs top to bottom: mostly empty cells, some tall gaps and some faint coloured classes.
export function WeekWall() {
  const cells = [];
  for (let column = 1; column <= 5; column++) {
    for (let row = 1; row <= 30;) {
      const seed = column * 101 + row;
      const span = 2 + (seed % 2);
      if (scattered(seed, 12)) cells.push(<span key={seed} className={styles.ghostClass}
        style={{ gridColumn: column, gridRow: `${row} / span ${span}`, '--c': colourAt(seed) } as Style} />);
      else if (scattered(seed + 50, 12)) cells.push(<span key={seed} style={{ gridColumn: column, gridRow: `${row} / span ${span}` }} />);
      else { cells.push(<span key={seed} className={styles.ghostCell} style={{ gridColumn: column, gridRow: row }} />); row++; continue; }
      row += span;
    }
  }
  return <div className={styles.weekWall}>{cells}</div>;
}

// Rings centred on the scene, where the sync icon sits. Two cuts from the centre up and out along the diagonals turn
// the top wedge into a Wi-Fi symbol.
export function SyncRings() {
  const mask = useId();
  const rings = Array.from({ length: Math.ceil((ringReach - firstRing) / ringGap) }, (_, i) => firstRing + i * ringGap);
  return <svg className={styles.rings} viewBox={`${-ringReach} ${-ringReach} ${ringReach * 2} ${ringReach * 2}`}>
    <mask id={mask} maskUnits="userSpaceOnUse" x={-ringReach} y={-ringReach} width={ringReach * 2} height={ringReach * 2}>
      <rect x={-ringReach} y={-ringReach} width={ringReach * 2} height={ringReach * 2} fill="white" />
      <g stroke="black" strokeWidth={48} strokeLinecap="round">
        <line x1={0} y1={0} x2={-ringReach} y2={-ringReach} /><line x1={0} y1={0} x2={ringReach} y2={-ringReach} />
      </g>
    </mask>
    <g mask={`url(#${mask})`}>
      {rings.map((radius, i) => <circle key={radius} r={radius} data-splotch={i % 5 === 3 || undefined} style={{ '--c': colourAt(i * 3 + 1) } as Style} />)}
    </g>
  </svg>;
}

// One row per term: teaching weeks in grey, then tinted recess, reading and exam weeks.
export function TermTimeline() {
  return <div className={styles.terms}>
    {Array.from({ length: 30 }, (_, t) => <div key={t} className={styles.term}>
      {[0, 1].map(copy => <span key={copy} className={styles.termRun}>
        <span className={styles.teachingBefore} />
        <span className={styles.special} style={{ '--c': colourAt(t * 3) } as Style} />
        <span className={styles.teachingAfter} />
        <span className={styles.special} style={{ '--c': colourAt(t * 3 + 1) } as Style} />
        <span className={styles.special} style={{ '--c': colourAt(t * 3 + 2) } as Style} />
        <span className={styles.special} style={{ '--c': colourAt(t * 3 + 2) } as Style} />
      </span>)}
    </div>)}
  </div>;
}

type Style = CSSProperties & Record<'--c', string>;

const colourAt = (i: number) => `var(--module-${moduleColours[i % moduleColours.length]})`;
const repeat = <T,>(items: T[], times: number) => Array.from({ length: times }, () => items).flat();

// Scattered but repeatable: a hash of the index decides which items are left out or coloured.
const scattered = (i: number, percent: number) => (Math.imul(i + 17, 2654435761) >>> 0) % 100 < percent;
