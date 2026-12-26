// Development sample data: a university Handbook with modules, classes, tasks, events, folders and notes, saved through
// the app's own stores. Dates are set around today, which falls in teaching week 4.
import { getDayOfWeek, type CalendarDate } from '@internationalized/date';
import type { ManagedDatabase } from '../src/shared/data/sqlite/managedDatabase';
import { databaseThrough } from '../src/shared/data/sqlite/managedDatabase';
import { createAcademicRepository } from '../src/shared/features/academic/data-access/academicRepository';
import type { SlotRecord } from '../src/shared/features/academic/domain/academicRecords';
import { createEventRepository } from '../src/shared/features/events/data-access/eventRepository';
import { createEventWhen } from '../src/shared/features/events/domain/event';
import { createFolderRepository } from '../src/shared/features/notes/data-access/folderRepository';
import { createNoteRepository } from '../src/shared/features/notes/data-access/noteRepository';
import { announceNoteText, onNoteTextChange } from '../src/shared/features/notes/data-access/noteStore';
import { startMarkdownSession } from '../src/shared/features/notes/editor/markdownSession';
import { createNoteMarkdown } from '../src/shared/features/notes/editor/noteMarkdown';
import { openNoteSession } from '../src/shared/features/notes/editor/noteSession';
import { createTaskRepository } from '../src/shared/features/tasks/data-access/taskRepository';
import { createDeadline, type TaskCategory, type TaskStatus } from '../src/shared/features/tasks/domain/task';
import { createNoteTextStore } from '../src/shared/sync/notes/noteTextStore';
import { createNoteVersionStore } from '../src/shared/sync/notes/noteVersionStore';

export const sampleHandbookName = 'Sample semester';
const timezone = 'Asia/Singapore';

type Code = 'CS2103T' | 'CS2106' | 'ST2334' | 'IS1108' | 'GEA1000';
type Class = [SlotRecord['weekday'], start: string, end: string, type: string, group: string, location: string];

const modules: { code: Code; name: string; colour: string; classes: Class[] }[] = [
  { code: 'CS2103T', name: 'Software Engineering', colour: 'sky', classes: [
    ['FRI', '16:00', '18:00', 'Lecture', 'L1', 'i3 Auditorium'], ['WED', '10:00', '11:00', 'Tutorial', 'T12', 'COM1-B103']] },
  { code: 'CS2106', name: 'Introduction to Operating Systems', colour: 'rust', classes: [
    ['TUE', '14:00', '16:00', 'Lecture', 'L1', 'LT15'], ['THU', '11:00', '12:00', 'Tutorial', 'T05', 'COM1-0210'],
    ['MON', '12:00', '13:00', 'Laboratory', 'B03', 'COM1-0114']] },
  { code: 'ST2334', name: 'Probability and Statistics', colour: 'green', classes: [
    ['MON', '16:00', '18:00', 'Lecture', 'L2', 'LT27'], ['THU', '16:00', '18:00', 'Lecture', 'L2', 'LT27'],
    ['WED', '14:00', '15:00', 'Tutorial', 'T08', 'S16-0430']] },
  { code: 'IS1108', name: 'Digital Ethics and Data Privacy', colour: 'violet', classes: [['TUE', '10:00', '12:00', 'Lecture', 'L1', 'LT19']] },
  { code: 'GEA1000', name: 'Quantitative Reasoning with Data', colour: 'ochre', classes: [['FRI', '10:00', '12:00', 'Tutorial', 'D21', 'ERC-SR9']] },
];

// The day is counted from today; null means no deadline.
const tasks: [Code | null, title: string, TaskCategory, TaskStatus, day: number | null, time?: string, description?: string][] = [
  ['CS2103T', 'Set up team repository', 'assignment', 'done', -15],
  ['ST2334', 'Tutorial 3 worksheet', 'tutorial', 'done', -4, '12:00'],
  ['IS1108', 'Reflection 1: consent and dark patterns', 'assignment', 'pending', -2],
  ['CS2106', 'Lab 2: process creation in C', 'assignment', 'ongoing', 1, '23:59',
    'Implement the simple shell with fork, exec and waitpid. Submit a zip on Canvas.'],
  ['CS2103T', 'iP increment: add deadlines and events', 'assignment', 'ongoing', 2],
  ['GEA1000', 'Quiz 2: sampling and study design', 'quiz', 'pending', 3, '18:00'],
  ['ST2334', 'Tutorial 5 questions', 'tutorial', 'pending', 4, '14:00'],
  [null, 'Appeal for hostel stay extension', 'admin', 'pending', 5, '17:00'],
  ['CS2106', 'Tutorial 4: scheduling', 'tutorial', 'pending', 5, '11:00'],
  [null, 'Pay tuition fees', 'admin', 'pending', 9],
  ['IS1108', 'Group presentation slides', 'assignment', 'pending', 13],
  ['CS2103T', 'Team project v1.2 release', 'assignment', 'pending', 27],
  ['ST2334', 'Assignment 2', 'assignment', 'pending', 32],
  [null, 'Renew library books', 'admin', 'pending', null],
];

// Exams and class-bound events are counted from this week's Monday, so they keep their weekday and miss the recess week.
const exams: [Code, title: string, day: number, start: string, end: string][] = [
  ['ST2334', 'Midterm test', 17, '18:30', '20:00'],
  ['CS2106', 'Midterm assessment', 43, '14:00', '15:30'],
  ['CS2103T', 'Final exam', 87, '09:00', '11:00'],
  ['ST2334', 'Final exam', 92, '13:00', '15:00'],
];

type Event = [Code | null, title: string, first: CalendarDate, last: CalendarDate, start: string | null, end: string | null];
const eventsAround = (today: CalendarDate, monday: CalendarDate): Event[] => [
  ['CS2103T', 'Team project meeting', today.add({ days: 1 }), today.add({ days: 1 }), '15:00', '16:30'],
  [null, 'Dinner with hall floormates', today.add({ days: 2 }), today.add({ days: 2 }), '19:00', '21:00'],
  [null, 'Career fair', today.add({ days: 6 }), today.add({ days: 6 }), null, null],
  ['ST2334', 'Consultation with Prof', monday.add({ days: 15 }), monday.add({ days: 15 }), '13:00', '14:00'],
  ['IS1108', 'Group presentation', monday.add({ days: 29 }), monday.add({ days: 29 }), '10:00', '12:00'],
  [null, 'NUS Hackathon', monday.add({ days: 33 }), monday.add({ days: 34 }), null, null],
];

const notes: [Code | null, folder: string | null, title: string, markdown: string][] = [
  ['CS2106', 'Lectures', 'L2: Process abstraction', `## What a process holds

- Memory context: text, data, heap, stack
- Hardware context: registers, program counter
- OS context: PID, process state

## Creating one

\`\`\`c
pid_t pid = fork();
if (pid == 0) {
    execlp("ls", "ls", NULL);
} else {
    wait(NULL);
}
\`\`\`

> \`fork()\` returns 0 in the child and the child PID in the parent.`],
  ['CS2106', 'Lectures', 'L3: Scheduling', `## Policies

| Policy | Preemptive | Watch out for |
| --- | --- | --- |
| FCFS | No | Convoy effect |
| SJF | No | Starvation |
| Round robin | Yes | Quantum too small |

Response time matters most for interactive systems.`],
  ['ST2334', 'Revision', 'Midterm cheatsheet', String.raw`## Bayes

$$
P(A \mid B) = \frac{P(B \mid A)\,P(A)}{P(B)}
$$

## Expectation and variance

- $E[aX+b] = aE[X]+b$
- $\mathrm{Var}(aX+b) = a^2\,\mathrm{Var}(X)$`],
  ['CS2103T', null, 'Team meeting notes', `## Kickoff

- [x] Agree on the product idea
- [x] Set up the team organisation
- [ ] Draft user stories
- [ ] Assign the v1.1 features

Next meeting: **this weekend**.`],
  ['IS1108', null, 'Presentation outline', `1. The case: a retailer inferring pregnancy from purchases
2. Stakeholders
3. Ethical lenses: consequentialist and rights-based
4. Recommendation`],
  [null, 'Personal', 'Semester goals', `- Keep lecture review within the same week
- Start assignments at least five days early
- Exercise twice a week`],
  [null, null, 'Groceries', `- [ ] Instant coffee
- [ ] Oats
- [ ] Detergent`],
];

/** Adds the sample Handbook and opens it; 'exists' leaves everything as it is. */
export async function seedSampleData(managedDatabase: ManagedDatabase, databaseName: string, today: CalendarDate): Promise<'added' | 'exists'> {
  const options = { managedDatabase };
  const academic = createAcademicRepository(databaseName, options);
  if ((await academic.listHandbooks()).some(handbook => handbook.name === sampleHandbookName)) return 'exists';

  const monday = today.subtract({ days: getDayOfWeek(today, 'en-GB') });
  const start = monday.subtract({ weeks: 3 });
  const day = (offset: number) => start.add({ days: offset }).toString();
  const academicYear = start.month >= 8 ? start.year : start.year - 1;
  const handbookId = crypto.randomUUID(), timetableId = crypto.randomUUID();
  const { handbook } = await academic.saveHandbook({
    id: handbookId, name: sampleHandbookName, educationLevel: 'university', studyYear: 2, academicPeriod: 'semester-2',
    academicYear: `${academicYear}/${academicYear + 1}`, institution: 'nus', programmeOrLevel: 'Computer Science',
    startDate: day(0), endDate: day(118), teachingPeriod: { start: day(0), end: day(118) },
    specialWeeks: [{ kind: 'recess', start: day(42), end: day(48) }, { kind: 'reading', start: day(98), end: day(104) },
      { kind: 'finals', start: day(105), end: day(118) }],
  }, timetableId);
  const { appDataId } = handbook;

  const moduleIds = new Map<Code, string>();
  for (const { code, name, colour, classes } of modules) {
    const moduleId = crypto.randomUUID();
    moduleIds.set(code, moduleId);
    await academic.saveModule({
      module: { schemaVersion: 1, id: moduleId, appDataId, handbookId, code, name, colour },
      slots: classes.map(([weekday, startTime, endTime, sessionType, classNumber, location]) => ({
        schemaVersion: 1, id: crypto.randomUUID(), appDataId, timetableId, moduleId, weekday, startTime, endTime, timezone,
        location, sessionType, classNumber, weekPattern: { kind: 'all' },
      })),
      removedSlots: [],
    });
  }
  const moduleOf = (code: Code | null) => code && moduleIds.get(code)!;

  // Each save is confirmed, so the app doesn't report it as recovered when it next opens.
  const taskRepository = createTaskRepository(databaseName, options);
  const deadline = (date: CalendarDate, time: string) => createDeadline(date.toString(), time, timezone);
  const saveTask = async (task: Omit<Parameters<typeof taskRepository.save>[0], 'id'>) => {
    const id = crypto.randomUUID();
    await taskRepository.save({ id, ...task });
    await taskRepository.confirmSave(`create:${id}`);
  };
  for (const [code, title, category, status, offset, time = '23:59', description = null] of tasks) {
    await saveTask({ title, moduleId: moduleOf(code), category, status,
      deadline: offset === null ? null : deadline(today.add({ days: offset }), time), description });
  }
  for (const [code, title, offset, from, to] of exams) {
    const date = monday.add({ days: offset });
    await saveTask({ title, moduleId: moduleOf(code), category: 'exam', status: 'pending',
      start: deadline(date, from), deadline: deadline(date, to), description: null });
  }

  const eventRepository = createEventRepository(databaseName, options);
  for (const [code, title, first, last, startTime, endTime] of eventsAround(today, monday)) {
    const id = crypto.randomUUID();
    await eventRepository.save({ id, title, moduleId: moduleOf(code), description: null,
      when: createEventWhen({ startDate: first.toString(), endDate: last.toString(), startTime, endTime }, timezone) });
    await eventRepository.confirmSave(`create:${id}`);
  }

  const folders = createFolderRepository(databaseName, options);
  const noteRepository = createNoteRepository(databaseName, options);
  const textStore = createNoteTextStore(databaseThrough(managedDatabase));
  const versions = createNoteVersionStore(databaseThrough(managedDatabase));
  const markdown = createNoteMarkdown();
  const folderIds = new Map<string, string>();
  for (const [code, folder, title, text] of notes) {
    const moduleId = moduleOf(code);
    if (folder && !folderIds.has(folder)) {
      folderIds.set(folder, (await folders.create({ id: crypto.randomUUID(), moduleId, parentFolderId: null, name: folder })).id);
    }
    const note = await noteRepository.create({ id: crypto.randomUUID(), title, moduleId, folderId: folder ? folderIds.get(folder)! : null });
    const session = await openNoteSession(note.id,
      { store: textStore, versions, onTextChange: onNoteTextChange, announce: announceNoteText });
    const editor = await startMarkdownSession({ session, markdown });
    if (editor.status !== 'open') throw new Error(`Couldn’t write the note “${title}”`);
    editor.update(text);
    await editor.finish();
    await session.close();
  }
  return 'added';
}
