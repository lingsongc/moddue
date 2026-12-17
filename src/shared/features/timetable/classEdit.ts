// Editing one class from the timetable grid: finds the class a stored slot belongs to, joining a class that runs past midnight
// back into one, and turns the edited class into the slots to write and the slot to remove.
import { joinOvernight, sessionError, splitOvernight, type ModuleDraft, type SessionDraft } from './timetableDraft';

export type ClassToEdit = { session: SessionDraft; partnerId: string | null };
export type ClassEditResult = { error: string } | { slots: SessionDraft[]; removedIds: string[] };

/** The class that includes the slot, with the id of its second slot when it runs past midnight; null if the slot is gone. */
export function classToEdit(slotId: string, moduleSessions: SessionDraft[], weekCount: number): ClassToEdit | null {
  const { sessions, partners } = joinOvernight(moduleSessions, weekCount);
  const session = sessions.find(item => item.id === slotId || partners[item.id] === slotId);
  return session ? { session: withAllWeeks(session, weekCount), partnerId: partners[session.id] ?? null } : null;
}

// Selected weeks that cover every teaching week are the same as running every week, so the editor offers Every Week.
function withAllWeeks(session: SessionDraft, weekCount: number): SessionDraft {
  const weeks = session.weeks;
  if (weeks?.kind !== 'selected') return session;
  const covers = Array.from({ length: weekCount }, (_, index) => index + 1).every(week => weeks.weeks.includes(week));
  return covers ? { ...session, weeks: { kind: 'all' } } : session;
}

/** The slots that store the edited class, and the second slot to remove when it no longer runs past midnight. */
export function classEditResult(edited: SessionDraft, partnerId: string | null, stored: SessionDraft[], modules: ModuleDraft[], weekCount: number, newId: () => string): ClassEditResult {
  const slots = splitOvernight(edited, () => partnerId ?? newId(), weekCount);
  const others = stored.filter(item => item.id !== edited.id && item.id !== partnerId);
  const error = slots.map(slot => sessionError(slot, [...others, ...slots], modules)).find(message => message !== null);
  if (error) return { error };
  return { slots, removedIds: partnerId && !slots.some(slot => slot.id === partnerId) ? [partnerId] : [] };
}
