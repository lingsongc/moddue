// What an equation or image in the open note can ask its page to do.
import { createContext, useContext } from 'react';
import type { NoteImages } from './noteImages';

export type NoteEditing = {
  /** False while the note is deleted, still opening or from a newer version. */
  canEdit: boolean;
  images: NoteImages;
  /** Each takes the position of the equation or image. */
  editEquation(position: number): void;
  describeImage(position: number): void;
  removeImage(position: number): void;
};

export const NoteEditingContext = createContext<NoteEditing | null>(null);

export function useNoteEditing(): NoteEditing {
  const editing = useContext(NoteEditingContext);
  if (!editing) throw new Error('This view needs an open note.');
  return editing;
}
