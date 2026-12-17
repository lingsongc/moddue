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
import { teachingWeekCount } from '../academicWeeks';
import { classTypesFor } from '../classTypes';
import { classEditResult, classToEdit, type SessionDraft } from '../timetableDraft';
import { sessionToSlot, slotToSession, timetableContent } from '../timetableRecords';
import { useTaskList } from '../../entries/useTaskList';
import type { TaskRecord } from '../../tasks/domain/task';
import { ExamDetails } from './ExamDetails';
import { ClassDetails } from './ClassDetails';
import { ClassEditDialog, type EditingClass } from './ClassEditDialog';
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
  const [editing, setEditing] = useState<EditingClass | null>(null);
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
  const weekCount = teachingWeekCount(saved!.handbook);
  const classTypes = classTypesFor(saved!.handbook.educationLevel, saved!.handbook.institution ?? null);
  const startEdit = () => {
    if (!slot || !module) return;
    const found = classToEdit(slot.record.id, saved!.slots.filter(item => item.record.moduleId === module.id).map(item => slotToSession(item.record)), weekCount);
    setSelectedId(null);
    if (found) setEditing({ ...found, module });
  };
  // Stores the edited class over its slots, adding or removing the second slot of a class running past midnight.
  const saveClass = async (edited: SessionDraft): Promise<string | null> => {
    if (!editing) return null;
    const moduleSlots = saved!.slots.filter(item => item.record.moduleId === editing.module.id);
    const result = classEditResult(edited, editing.partnerId, moduleSlots.map(item => slotToSession(item.record)), loaded.modules, weekCount, () => crypto.randomUUID());
    if ('error' in result) return result.error;
    const moduleRecord = saved!.modules.find(item => item.record.id === editing.module.id);
    const zone = moduleSlots.find(item => item.record.id === edited.id)?.record.timezone;
    if (!moduleRecord || !zone) return 'This class was removed, probably on another device.';
    const scope = { appDataId: saved!.handbook.appDataId, handbookId: saved!.handbook.id, timetableId: saved!.timetable.id, timezone: zone };
    try {
      await academicRepository.saveModule({
        module: moduleRecord,
        slots: result.slots.map(item => {
          const stored = moduleSlots.find(existing => existing.record.id === item.id);
          const record = sessionToSlot(item, scope);
          return stored ? { ...stored, record } : record;
        }),
        removedSlots: moduleSlots.filter(item => result.removedIds.includes(item.record.id)),
      });
      return null;
    } catch {
      return 'Couldn’t save this class on this device. Check available storage and try again.';
    }
  };
  return <>
    <TimetableViews calendar={saved!.handbook} modules={loaded.modules} sessions={loaded.sessions}
      timezone={saved?.slots[0]?.record.timezone} exams={exams} onSelectClass={setSelectedId} />
    {examId && <ExamDetails taskId={examId} presentation={detailsAs} onClose={() => setSelectedId(null)} onEditingChange={onEditingChange} />}
    <ClassDetails selected={selected} presentation={detailsAs} onClose={() => setSelectedId(null)}
      onEdit={startEdit} onDelete={item => academicRepository.deleteClass(item)} />
    <ClassEditDialog editing={editing} classTypes={classTypes} weekCount={weekCount} presentation={detailsAs} onClose={() => setEditing(null)} onSave={saveClass} />
  </>;
}

// The open Handbook's saved tasks, refreshed whenever saved data changes, for the exam blocks in the weekly timetable.
function useExamTasks(): TaskRecord[] {
  const { query } = useTaskList();
  return query.status === 'loaded' ? query.value.tasks.map(task => task.record) : [];
}
