// The timetable's two views: Current, the classes running in one week at a time with a week bar to move between
// weeks, and Overall, every class with its weeks. Non-teaching weeks show a muted grid with a message.
import { useMemo, useState } from 'react';
import { getLocalTimeZone } from '@internationalized/date';
import { Tabs } from '../../../components/Tabs/Tabs';
import { useNow } from '../../../time/useNow';
import { academicWeeks, runsInWeek, weekIndexOn, weekLabel, type AcademicWeek } from '../academicWeeks';
import type { ModuleDraft, SessionDraft } from '../timetableDraft';
import { timetableDate } from '../timetableLayout';
import { initialWeekIndex, stepWeek } from '../weekNavigation';
import { TimetableGrid } from './TimetableGrid/TimetableGrid';
import { WeekHeader } from './WeekHeader/WeekHeader';

type TimetableViewsProps = {
  calendar: Parameters<typeof academicWeeks>[0]; modules: ModuleDraft[]; sessions: SessionDraft[]; timezone?: string;
  onSelectClass(sessionId: string): void;
};

const breakNames = { recess: 'Recess', reading: 'Reading Week', exam: 'Exam Week' };

function noTimetableMessage(week: AcademicWeek): string | undefined {
  if (week.kind === 'teaching') return undefined;
  return `No timetable during ${week.kind === 'holiday' ? `the ${weekLabel(week)}` : breakNames[week.kind]}`;
}

export function TimetableViews({ calendar, modules, sessions, timezone = getLocalTimeZone(), onSelectClass }: TimetableViewsProps) {
  const weeks = useMemo(() => academicWeeks(calendar), [calendar]);
  const today = timetableDate(timezone, useNow());
  const todayIndex = initialWeekIndex(weeks, today);
  const [view, setView] = useState<'current' | 'overall'>('current');
  const [chosen, setChosen] = useState<number | null>(null);
  const index = Math.min(chosen ?? todayIndex, weeks.length - 1);
  const week = weeks[index];

  const current = week && <>
    <WeekHeader week={week} canGoBack={index > 0} canGoForward={index < weeks.length - 1} showToday={index !== todayIndex}
      onPrevious={() => setChosen(stepWeek(index, -1, weeks.length))} onNext={() => setChosen(stepWeek(index, 1, weeks.length))}
      onToday={() => setChosen(null)} />
    <TimetableGrid modules={modules} sessions={sessions} shown={sessions.filter(session => runsInWeek(session.weeks, week))}
      timezone={timezone} mutedMessage={noTimetableMessage(week)} showToday={index === weekIndexOn(weeks, today)} onSelectClass={onSelectClass} />
  </>;
  return <Tabs aria-label="Timetable view" selectedKey={weeks.length ? view : 'overall'}
    onSelectionChange={key => setView(key === 'overall' ? 'overall' : 'current')} items={[
      { id: 'current', label: 'Current', isDisabled: !weeks.length, children: current },
      { id: 'overall', label: 'Overall', children: <TimetableGrid modules={modules} sessions={sessions} timezone={timezone} onSelectClass={onSelectClass} /> },
    ]} />;
}
