// Saves the final exams read from a NUSMods link as exam tasks in the open Handbook's modules. Each exam's task ID comes
// from its module, so importing again adds nothing, and an exam already saved, edited or deleted is never overwritten.
import type { ModuleRecord } from '../academic/domain/academicRecords';
import { formatShortMonth } from '../../time/shortMonths';
import { createDeadline, type NewTask } from '../tasks/domain/task';
import { nusmodsTimezone, type NusmodsExam } from './nusmodsImport';

type ExamTaskStore = { load(id: string): Promise<unknown>; save(task: NewTask): Promise<unknown> };

export async function saveNusmodsExams(exams: NusmodsExam[], modules: { record: ModuleRecord }[], tasks: ExamTaskStore): Promise<void> {
  for (const exam of exams) {
    const module = modules.find(({ record }) => record.code === exam.code)?.record;
    if (!module) continue;
    const id = `nusmods-exam-${module.id}`;
    if (await tasks.load(id)) continue;
    await tasks.save({
      id, title: `${exam.code} Final Exam`, moduleId: module.id, category: 'exam', status: 'pending',
      start: createDeadline(exam.date, exam.startTime, nusmodsTimezone), deadline: createDeadline(exam.date, exam.endTime, nusmodsTimezone),
    });
  }
}

/** One line of the import summary, such as "CS2040S · Fri, 27 Nov 2026, 13:00–15:00". */
export function examSummary(exam: NusmodsExam): string {
  const day = formatShortMonth(new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
    new Date(`${exam.date}T00:00:00Z`));
  return `${exam.code} · ${day}, ${exam.startTime}–${exam.endTime}`;
}
