// The icon of each kind of annotation, for the toolbar and the list.
import { Highlighter, MessageSquare, Pen, Scribble, Strikethrough, Type, Underline } from '@keyline-icons/react';
import type { AnnotationKind } from '../domain/annotation';

const icons = { highlight: Highlighter, underline: Underline, strikethrough: Strikethrough, pen: Pen, highlighter: Scribble,
  comment: MessageSquare, textBox: Type } satisfies Record<AnnotationKind, unknown>;

export function AnnotationIcon({ kind }: { kind: AnnotationKind }) {
  const Icon = icons[kind];
  return <Icon />;
}
