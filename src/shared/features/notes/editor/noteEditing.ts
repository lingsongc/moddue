// What an equation or image in the open note can ask its page to do.
import { createContext, useContext } from 'react';
import type { NoteImages } from './noteImages';
import type { HeldPosition } from './noteInsertion';

export type MathFieldHandle = { element: HTMLElement; focus(): void; insert(template: string, takeFocus: boolean): void };
/** Which way an equation is left: the cursor goes before or after it, nowhere for 'blur' and 'keep'. Leaving removes an
 *  empty one, except by 'keep'. */
export type MathLeave = 'before' | 'after' | 'remove' | 'blur' | 'keep';
/** The equation open in the math field, shared by the field and its toolbar. */
export type MathSession = {
  at: HeldPosition;
  block: boolean;
  /** A table's cell holds only inline equations. */
  inlineOnly: boolean;
  /** Where the field's cursor was, for a field put back after a redraw. */
  caret: number | null;
  field: MathFieldHandle | null;
  attach(field: MathFieldHandle): void;
  detach(): void;
  write(latex: string): void;
  leave(how: MathLeave): void;
  changedElsewhere(): void;
  checkFocus(): void;
  toggleBlock(): void;
  editSource(): void;
};

export type NoteEditing = {
  /** False while the note is deleted, still opening or from a newer version. */
  canEdit: boolean;
  images: NoteImages;
  /** Each takes the position of the equation or image. */
  editEquation(position: number): void;
  /** The open equation, when it is the one at this position. */
  mathAt(position: number): MathSession | null;
  describeImage(position: number): void;
  removeImage(position: number): void;
};

export const NoteEditingContext = createContext<NoteEditing | null>(null);

export function useNoteEditing(): NoteEditing {
  const editing = useContext(NoteEditingContext);
  if (!editing) throw new Error('This view needs an open note.');
  return editing;
}
