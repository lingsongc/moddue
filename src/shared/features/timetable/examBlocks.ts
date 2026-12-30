// Exam tasks as timetable blocks: an exam with a start is placed on the day and time it was entered in, whatever
// timezone this device is in, in the week that day falls in.
import { parseDate } from '@internationalized/date';
import { clockToMinutes, endOfDay } from '../../time/clockTime';
import type { Deadline, TaskRecord } from '../tasks/domain/task';
import type { AcademicWeek } from './academicWeeks';
import { weekdays, type ClassDraft } from './timetableDraft';

export const examBlockPrefix = 'exam:';

type TimedExam = TaskRecord & { moduleId: string; start: Deadline; deadline: Deadline };

/** The exam tasks that can be shown: a module's exam with both a start and an end. */
export function timedExams(tasks: TaskRecord[]): TimedExam[] {
  return tasks.filter((task): task is TimedExam => task.category === 'exam' && task.moduleId !== null && Boolean(task.start) && task.deadline !== null);
}

/** The block ID for an exam task, and the task ID for a block ID (null for a class). */
export const examBlockId = (taskId: string) => `${examBlockPrefix}${taskId}`;
export const examTaskId = (classId: string) => classId.startsWith(examBlockPrefix) ? classId.slice(examBlockPrefix.length) : null;

/** Blocks for the given exams, as classes of type Exam; those on a day outside the week are left out when a week is given. */
export function examBlocksFor(tasks: TaskRecord[], week?: AcademicWeek): ClassDraft[] {
  return timedExams(tasks).flatMap(({ id, moduleId, start, deadline }) => {
    const date = start.enteredDate;
    if (week && (date < week.start || date > week.end)) return [];
    const sameDay = deadline.enteredDate === date;
    const day = weekdays[(parseDate(date).toDate('UTC').getUTCDay() + 6) % 7];
    return [{ id: examBlockId(id), moduleId, day, start: clockToMinutes(start.enteredTime),
      end: sameDay ? clockToMinutes(deadline.enteredTime) : endOfDay, location: '', type: 'Exam', group: '' }];
  });
}
