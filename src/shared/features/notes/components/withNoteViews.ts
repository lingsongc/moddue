// Adds the views that need React, for checklists, equations, images and files, to a note's nodes.
import type { Extensions } from '@tiptap/core';
import { withEquationViews } from '../editor/EquationView';
import { withFileView } from '../editor/NoteFileView';
import { withImageView } from '../editor/NoteImageView';
import { withChecklistView } from './ChecklistItemView';

export const withNoteViews = (extensions: Extensions): Extensions => withFileView(withImageView(withEquationViews(withChecklistView(extensions))));
