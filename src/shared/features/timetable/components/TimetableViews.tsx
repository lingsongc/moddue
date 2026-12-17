// The timetable's two views, chosen from the bar's view button: Current, the classes running in one week at a time with a week bar to move between
// weeks, and Overall, every class with its weeks. Exams appear in Current on their day. A non-teaching week without
// exams shows a muted grid with a message.
import { useMemo, useState } from 'react';
import { getLocalTimeZone } from '@internationalized/date';
import { useNow } from '../../../time/useNow';
import { academicWeeks, runsInWeek, weekIndexOn, weekLabel, type AcademicWeek } from '../academicWeeks';
import type { TaskRecord } from '../../tasks/domain/task';
import { examSessions } from '../examBlocks';
import type { ModuleDraft, SessionDraft } from '../timetableDraft';
import { timetableDate } from '../timetableLayout';
import { initialWeekIndex, stepWeek } from '../weekNavigation';
import { TimetableGrid } from './TimetableGrid/TimetableGrid';
import { WeekHeader, type TimetableView } from './WeekHeader/WeekHeader';

type TimetableViewsProps = {
  calendar: Parameters<typeof academicWeeks>[0]; modules: ModuleDraft[]; sessions: SessionDraft[]; timezone?: string; exams?: TaskRecord[];
  onSelectClass(sessionId: string): void;
};

// A week without classes shows its exams in at least this many hours.
const minimumExamHours = 8;
const breakNames = { recess: 'Recess', reading: 'Reading Week', exam: 'Exam Week', vacation: 'Vacation' };

function breakName(week: AcademicWeek): string {
  return week.kind === 'holiday' ? `the ${weekLabel(week)}` : breakNames[week.kind as keyof typeof breakNames];
}

export function TimetableViews({ calendar, modules, sessions, timezone = getLocalTimeZone(), exams = [], onSelectClass }: TimetableViewsProps) {
  const weeks = useMemo(() => academicWeeks(calendar), [calendar]);
  const today = timetableDate(timezone, useNow());
  const todayIndex = initialWeekIndex(weeks, today);
  const [view, setView] = useState<TimetableView>('current');
  const [chosen, setChosen] = useState<number | null>(null);
  const index = Math.min(chosen ?? todayIndex, weeks.length - 1);
  const week = weeks[index];
  const examBlocks = week ? examSessions(exams, week) : [];
  // Saturday and Sunday show only in weeks that have something on them. A teaching week's hours follow the
  // overall timetable, widened for its exams; other weeks show their exams in a window of at least eight hours.
  const framed = useMemo(() => [...sessions, ...examSessions(exams)], [sessions, exams]);
  const classes = week ? sessions.filter(session => runsInWeek(session.weeks, week)) : [];
  const noClasses = week && week.kind !== 'teaching';

  const showing = week ? view : 'overall';
  const weekControls = week && {
    week, weeks, todayWeek: weeks[todayIndex], canGoBack: index > 0, canGoForward: index < weeks.length - 1,
    onPrevious: () => setChosen(stepWeek(index, -1, weeks.length)), onNext: () => setChosen(stepWeek(index, 1, weeks.length)), onToday: () => setChosen(null),
  };
  return <>
    <WeekHeader view={showing} onViewChange={setView} weekControls={weekControls} />
    {showing === 'current' && week
      ? <TimetableGrid modules={modules} sessions={framed} shown={[...classes, ...examBlocks]} timezone={timezone}
        hoursFrom={noClasses ? examBlocks : [...sessions, ...examBlocks]} minimumHours={noClasses ? minimumExamHours : 0}
        mutedMessage={noClasses && !examBlocks.length ? `No timetable during ${breakName(week)}` : undefined} showToday={index === weekIndexOn(weeks, today)} onSelectClass={onSelectClass} />
      : <TimetableGrid modules={modules} sessions={sessions} timezone={timezone} onSelectClass={onSelectClass} />}
  </>;
}
