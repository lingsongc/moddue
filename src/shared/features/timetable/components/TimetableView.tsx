// Timetable page content: the open Handbook's saved classes in the Current and Overall weekly grids, refreshed whenever academic records
// change, with prompts to create a Handbook or enter classes when there is nothing to show. While timetable setup is incomplete
// it shows nothing, below the shell's setup warning. Pressing a class opens its details; pressing an exam opens its task.
import { useState } from 'react';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { academicRepository } from '../../academic/data-access/academicStore';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import type { TaskEditorState } from '../../entries/components/TaskEditor';
import { examTaskId } from '../examBlocks';
import { timetableContent } from '../timetableRecords';
import { useExamTasks } from '../useExamTasks';
import { ExamDetails } from './ExamDetails';
import { ClassDetails } from './ClassDetails';
import { TimetableViews } from './TimetableViews';
import styles from './TimetableView.module.css';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';

type TimetableViewProps = {
  detailsAs: Presentation;
  onCreateHandbook: () => void;
  onEnterTimetable: (moduleId?: string) => void;
  onEditingChange?: (editor: TaskEditorState | null) => void;
};

export function TimetableView({ detailsAs, onCreateHandbook, onEnterTimetable, onEditingChange }: TimetableViewProps) {
  const academicText = useAcademicTerminology();
  const timetable = useSavedTimetable();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const exams = useExamTasks();

  if (timetable.status === 'loading') return <p role="status">Loading your timetable…</p>;
  if (timetable.status === 'failed') return <InlineNotice tone="error">Couldn’t open your timetable on this device. Reload to try again.</InlineNotice>;
  const saved = timetable.saved;
  const loaded = timetableContent(saved);
  if (loaded.status === 'no-handbook') return <div className={styles.prompt}>
    <InlineNotice tone="info">Create a Handbook to set up your timetable.</InlineNotice>
    <div><Button onPress={onCreateHandbook}>Create Handbook</Button></div>
  </div>;
  if (loaded.status === 'setup-incomplete') return null;
  if (loaded.status === 'empty') return <div className={styles.prompt}>
    <InlineNotice tone="info">{academicText('Enter your modules and weekly timetable to see scheduled classes here.')}</InlineNotice>
    <div><Button onPress={() => onEnterTimetable()}>Enter timetable</Button></div>
  </div>;

  const examId = selectedId && examTaskId(selectedId);
  const slot = saved?.slots.find(item => item.record.id === selectedId);
  const session = loaded.sessions.find(item => item.id === selectedId);
  const module = loaded.modules.find(item => item.id === session?.moduleId);
  const selected = slot && session && module ? { slot, session, module, timezone: slot.record.timezone } : null;
  return <>
    <TimetableViews calendar={saved!.handbook} modules={loaded.modules} sessions={loaded.sessions}
      timezone={saved?.slots[0]?.record.timezone} exams={exams} onSelectClass={setSelectedId} />
    {examId && <ExamDetails taskId={examId} presentation={detailsAs} onClose={() => setSelectedId(null)} onEditingChange={onEditingChange} />}
    <ClassDetails selected={selected} presentation={detailsAs} onClose={() => setSelectedId(null)}
      onEdit={onEnterTimetable} onDelete={item => academicRepository.deleteClass(item)} />
  </>;
}
